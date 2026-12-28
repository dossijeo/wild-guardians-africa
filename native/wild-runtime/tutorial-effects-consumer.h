#pragma once
#include "response-effects.h"
#include "tutorial-flow.h"
#include <functional>
#include <optional>
#include <string>
#include <utility>
#include <vector>

// One presentation-consumer thread. Authority and transport remain elsewhere.
class TutorialEffectsConsumer {
  public:
    using Json = nlohmann::json;
    enum class Status {
        applied,
        duplicate,
        wrongSession,
        outOfOrder,
        unmatched,
        invalid,
        profileFailed,
        outcomePending,
        closed
    };
    struct Outcome {
        std::uint64_t ticket = 0;
        std::string requestId, action, note, error;
        std::optional<bool> accepted;
    };
    // Persist must be atomic/idempotent for the (session,sequence) key.
    using Persist = std::function<bool(std::uint64_t, std::uint64_t, const std::vector<std::string> &)>;

  private:
    std::uint64_t session_, last_ = 0;
    std::string language_;
    TutorialPresentation &reading_;
    TutorialFlow &flow_;
    Json normal_ = nullptr, hiringNarration_ = nullptr;
    bool hiring_ = false, closed_ = false;
    std::string closeReason_, sentRequest_, lastRequest_;
    std::optional<TutorialDismiss> sent_;
    std::optional<Outcome> outcome_;
    static std::optional<TutorialView> decode(const Json &p, const std::string &lang) {
        if (p.is_null())
            return std::nullopt;
        if (!p.is_object())
            throw std::invalid_argument("reading object");
        TutorialView v;
        v.id = p.at("id").get<std::string>();
        if (p.contains("variant") && !p.at("variant").is_null())
            v.variant = p.at("variant").get<std::string>();
        v.language = lang;
        v.text = p.at("text").get<std::string>();
        v.reading = p.value("reading", false);
        v.canSkip = p.value("canSkip", false);
        v.narrate = p.value("narrate", true);
        if (v.id.empty() || v.text.size() > 65536)
            throw std::invalid_argument("reading fields");
        return v;
    }

  public:
    TutorialEffectsConsumer(std::uint64_t session, std::string language, TutorialPresentation &reading,
                            TutorialFlow &flow)
        : session_(session), language_(std::move(language)), reading_(reading), flow_(flow) {
        if (!session_ || (language_ != "es" && language_ != "en"))
            throw std::invalid_argument("session or language");
    }
    bool uses(std::uint64_t session, const TutorialPresentation &reading,
              const TutorialFlow &flow) const noexcept {
        return session == session_ && &reading == &reading_ && &flow == &flow_;
    }
    bool appliedCommand(std::uint64_t id) const {
        return !closed_ && !sent_ && last_ && lastRequest_ == "cmd:" + std::to_string(id);
    }
    bool canTrack(const TutorialDismiss &ticket) const {
        return !closed_ && !sent_ && !outcome_ && reading_.pendingMatches(ticket) && reading_.view() &&
               reading_.view()->id == ticket.id && reading_.view()->variant == ticket.variant;
    }
    // Call once after the session owner has accepted this request for sending.
    // This marks correlation only: the callback performs no action or transport.
    bool trackSent(const std::string &requestId, const TutorialDismiss &ticket) {
        if (requestId.empty() || !canTrack(ticket))
            return false;
        if (!flow_.request(reading_, ticket, true, [](const TutorialDismiss &) {}))
            return false;
        sentRequest_ = requestId;
        sent_ = ticket;
        return true;
    }
    Status apply(const ResponseEffects::Batch &b, const Persist &persist) {
        if (b.session != session_)
            return Status::wrongSession;
        if (b.sequence == last_)
            return Status::duplicate;
        if (b.sequence < last_)
            return Status::outOfOrder;
        if (closed_)
            return Status::closed;
        if (!b.events.is_array())
            return Status::invalid;
        try {
            Json nextNormal = normal_, nextHiring = hiringNarration_;
            bool nextHiringState = hiring_, terminal = false;
            std::string terminalReason;
            std::vector<std::string> records;
            std::optional<bool> accepted;
            Json tutorialValue = nullptr;
            bool hasTutorialValue = false;
            std::string note, error;
            for (const auto &e : b.events) {
                const auto type = e.at("type").get<std::string>();
                if (type == "transition") {
                    const auto field = e.at("field").get<std::string>();
                    const auto &value = e.at("value");
                    if (field == "hiring")
                        nextHiringState = value.get<bool>();
                    else if (field == "tutorial.presentation")
                        nextNormal = value;
                    else if (field == "tutorial.hiringNarration")
                        nextHiring = value;
                } else if (type == "profile")
                    records.push_back(e.at("value").get<std::string>());
                else if (type == "tutorialResult") {
                    tutorialValue = e.at("value");
                    hasTutorialValue = true;
                } else if (type == "error")
                    error = e.at("value").get<std::string>();
                else if (type == "commandResult") {
                    if (e.at("action").get<std::string>() != b.action)
                        return Status::invalid;
                    note = e.value("note", std::string{});
                    if (e.contains("error"))
                        error = e.at("error").get<std::string>();
                } else if (type == "sessionClosed") {
                    terminal = true;
                    terminalReason = e.at("value").get<std::string>();
                }
            }
            const bool resolves = b.action == "tutorialDismiss" || b.action == "tutorialSkip";
            if (resolves && (!sent_ || sent_->skip != (b.action == "tutorialSkip") ||
                             sentRequest_ != b.requestId || !reading_.pendingMatches(*sent_)))
                return Status::unmatched;
            if (resolves && hasTutorialValue) {
                if (!tutorialValue.is_boolean())
                    return Status::invalid;
                accepted = tutorialValue.get<bool>();
            }
            if ((resolves || terminal) && outcome_)
                return Status::outcomePending;
            std::optional<Outcome> outcome;
            if (resolves)
                outcome = Outcome{sent_->ticket, b.requestId, b.action, note, error, accepted};
            auto selected = decode(nextHiringState ? nextHiring : nextNormal, language_);
            if (!records.empty()) {
                try {
                    if (!persist || !persist(session_, b.sequence, records))
                        return Status::profileFailed;
                } catch (...) {
                    return Status::profileFailed;
                }
            }
            if (resolves) {
                if (!flow_.resolve(reading_))
                    return Status::unmatched;
                sent_.reset();
                sentRequest_.clear();
            }
            // Mirror scheduling transitions only after the corresponding reply;
            // this projection never dispatches an action itself.
            if (b.action == "tutorialPresent")
                flow_.sent(TutorialFlow::Next::Present);
            else if (b.action == "tutorialUpdate")
                flow_.sent(TutorialFlow::Next::Update);
            else if (b.action == "advance")
                flow_.sent(TutorialFlow::Next::Advance);
            else if (b.action != "start" && b.action != "tutorialGuide" && b.action != "tutorialDismiss" &&
                     b.action != "tutorialSkip" && b.action != "sessionClose")
                flow_.sent(TutorialFlow::Next::Command);
            if (terminal) {
                if (sent_) {
                    flow_.resolve(reading_);
                    sent_.reset();
                    sentRequest_.clear();
                }
                flow_.apply(reading_, std::nullopt);
                closed_ = true;
                closeReason_ = std::move(terminalReason);
            } else
                flow_.apply(reading_, std::move(selected));
            normal_ = std::move(nextNormal);
            hiringNarration_ = std::move(nextHiring);
            hiring_ = nextHiringState;
            lastRequest_ = b.requestId;
            last_ = b.sequence;
            if (outcome)
                outcome_ = std::move(outcome);
            return Status::applied;
        } catch (const Json::exception &) {
            return Status::invalid;
        } catch (const std::invalid_argument &) {
            return Status::invalid;
        }
    }
    std::optional<Outcome> takeOutcome() { return std::exchange(outcome_, std::nullopt); }
    bool closed() const noexcept { return closed_; }
    const std::string &closeReason() const noexcept { return closeReason_; }
};
