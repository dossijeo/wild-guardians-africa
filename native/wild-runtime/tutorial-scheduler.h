#pragma once
#include "tutorial-flow.h"
#include "tutorial-effects-consumer.h"
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>

// Scheduling only. One owner thread serializes calls; no audio or renderer.
class TutorialScheduler {
  public:
    enum class Kind { None, Command, Advance, Present, Update, Dismiss };
    enum class Admission { accepted, notAccepted, stale, busy, unknown };
    struct Inputs {
        bool command = false, advance = false, hiring = false, hiringCommand = false, userPaused = false,
             authorityPaused = false, transportBusy = false;
    };
    struct Decision {
        Kind kind = Kind::None;
        std::uint64_t session = 0, revision = 0, nonce = 0;
        std::optional<TutorialDismiss> ticket;
        std::string language;
    };

  private:
    std::uint64_t session_, revision_ = 0, nonce_ = 0, inFlightId_ = 0, lastAdmitted_ = 0;
    std::optional<Decision> selected_;
    TutorialPresentation &reading_;
    TutorialFlow &flow_;
    TutorialEffectsConsumer *effects_ = nullptr;
    std::optional<TutorialDismiss> queued_;
    std::string queuedLanguage_;
    Kind inFlight_ = Kind::None;
    bool unknown_ = false;
    static bool same(const std::optional<TutorialView> &a, const std::optional<TutorialView> &b) {
        if (a.has_value() != b.has_value())
            return false;
        return !a || (a->id == b->id && a->variant == b->variant && a->language == b->language);
    }
    void cancelQueued() {
        if (queued_) {
            reading_.resolved(queued_->ticket);
            queued_.reset();
            queuedLanguage_.clear();
        }
    }
    static TutorialFlow::Next flowKind(Kind k) {
        switch (k) {
        case Kind::Command:
            return TutorialFlow::Next::Command;
        case Kind::Advance:
            return TutorialFlow::Next::Advance;
        case Kind::Present:
            return TutorialFlow::Next::Present;
        case Kind::Update:
            return TutorialFlow::Next::Update;
        default:
            return TutorialFlow::Next::None;
        }
    }

  public:
    TutorialScheduler(std::uint64_t session, TutorialPresentation &reading, TutorialFlow &flow)
        : session_(session), reading_(reading), flow_(flow) {
        if (!session)
            throw std::invalid_argument("invalid session");
    }
    // In a threaded session the consumer owns request, sent, resolve and projection.
    // The scheduler owns selection, admission and the one outstanding command ID.
    TutorialScheduler(std::uint64_t session, TutorialPresentation &reading, TutorialFlow &flow,
                      TutorialEffectsConsumer &effects)
        : TutorialScheduler(session, reading, flow) {
        if (!effects.uses(session, reading, flow))
            throw std::invalid_argument("mismatched tutorial consumer");
        effects_ = &effects;
    }
    // Ordered authority publication; an unsent old ticket is invalidated even
    // if the old identity happens to return in a later publication.
    void confirmed(std::optional<TutorialView> next) {
        if (!same(reading_.view(), next) || (queued_ && queued_->skip && next && !next->canSkip)) {
            ++revision_;
            cancelQueued();
        }
        flow_.apply(reading_, std::move(next));
    }
    bool queue(const TutorialDismiss &ticket) {
        const auto &v = reading_.view();
        if (unknown_ || queued_ || inFlight_ == Kind::Dismiss || !v || !reading_.pendingMatches(ticket) ||
            v->id != ticket.id || v->variant != ticket.variant)
            return false;
        selected_.reset();
        queued_ = ticket;
        queuedLanguage_ = v->language;
        return true;
    }
    void cancelUnsent() {
        cancelQueued();
        ++revision_;
    }
    Decision choose(const Inputs &in) {
        Decision d;
        d.session = session_;
        d.revision = revision_;
        d.nonce = ++nonce_;
        if (unknown_ || inFlight_ != Kind::None || in.transportBusy)
            return *(selected_ = d);
        if (in.hiringCommand && !in.command)
            return *(selected_ = d);
        if (in.hiring && in.hiringCommand) {
            d.kind = Kind::Command;
            return *(selected_ = d);
        }
        if (queued_ && !in.hiring) {
            d.kind = Kind::Dismiss;
            d.ticket = queued_;
            d.language = queuedLanguage_;
            return *(selected_ = d);
        }
        auto next = flow_.next(in.command, !effects_ && in.advance && !in.userPaused && !in.authorityPaused &&
                                               !in.hiring);
        switch (next) {
        case TutorialFlow::Next::Command:
            d.kind = Kind::Command;
            break;
        case TutorialFlow::Next::Advance:
            d.kind = Kind::Advance;
            break;
        case TutorialFlow::Next::Present:
            d.kind = Kind::Present;
            break;
        case TutorialFlow::Next::Update:
            d.kind = Kind::Update;
            break;
        default:
            break;
        }
        return *(selected_ = d);
    }
    // Sender must be synchronous and non-reentrant. false means definitely not
    // enqueued; an exception is uncertain and permanently stops retries.
    template <class Sender> Admission admit(const Decision &d, std::uint64_t requestId, Sender send) {
        if (unknown_)
            return Admission::unknown;
        if (inFlight_ != Kind::None)
            return Admission::busy;
        if (!selected_ || d.session != session_ || d.revision != revision_ || d.nonce != nonce_ ||
            d.kind != selected_->kind || d.language != selected_->language ||
            d.ticket.has_value() != selected_->ticket.has_value() || d.kind == Kind::None ||
            requestId <= lastAdmitted_)
            return Admission::stale;
        if (d.kind == Kind::Dismiss &&
            (!queued_ || !d.ticket || !reading_.view() || !reading_.pendingMatches(*d.ticket) ||
             queued_->ticket != d.ticket->ticket || reading_.view()->id != d.ticket->id ||
             reading_.view()->variant != d.ticket->variant || queuedLanguage_ != d.language ||
             reading_.view()->language != d.language || (d.ticket->skip && !reading_.view()->canSkip)))
            return Admission::stale;
        if (effects_ && (effects_->closed() || (d.ticket && !effects_->canTrack(*d.ticket))))
            return Admission::busy;
        try {
            if (!send(d, requestId))
                return Admission::notAccepted;
        } catch (...) {
            unknown_ = true;
            return Admission::unknown;
        }
        selected_.reset();
        lastAdmitted_ = requestId;
        if (d.kind == Kind::Dismiss) {
            // Owner already accepted the request. This callback only marks the
            // TutorialFlow ticket; it must never submit the command again.
            bool tracked = false;
            try {
                tracked = effects_ ? effects_->trackSent("cmd:" + std::to_string(requestId), *d.ticket)
                                   : flow_.request(reading_, *d.ticket, true, [](const TutorialDismiss &) {});
            } catch (...) {
                unknown_ = true;
                return Admission::unknown;
            }
            if (!tracked) {
                unknown_ = true;
                return Admission::unknown;
            }
            queued_.reset();
            queuedLanguage_.clear();
        } else if (!effects_)
            flow_.sent(flowKind(d.kind));
        inFlight_ = d.kind;
        inFlightId_ = requestId;
        return Admission::accepted;
    }
    // A reply is never inferred from elapsed time. The owner supplies a
    // matching response and an optional confirmed projection.
    bool complete(std::uint64_t session, std::uint64_t requestId, bool hasProjection,
                  std::optional<TutorialView> view) {
        if (unknown_ || session != session_ || !requestId || requestId != inFlightId_ ||
            inFlight_ == Kind::None)
            return false;
        // Profile retries and unrelated observations cannot complete a command.
        if (effects_ && (hasProjection || !effects_->appliedCommand(requestId)))
            return false;
        if (queued_ &&
            (!reading_.view() || queued_->id != reading_.view()->id ||
             queued_->variant != reading_.view()->variant || queuedLanguage_ != reading_.view()->language ||
             (queued_->skip && !reading_.view()->canSkip)))
            cancelUnsent();
        if (!effects_ && inFlight_ == Kind::Dismiss && !flow_.resolve(reading_)) {
            unknown_ = true;
            return false;
        }
        inFlight_ = Kind::None;
        inFlightId_ = 0;
        if (hasProjection)
            confirmed(std::move(view));
        return true;
    }
    bool uncertain() const noexcept { return unknown_; }
};
