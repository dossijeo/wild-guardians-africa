#pragma once
#include "guide-tutorial-effects-consumer.h"
#include "tutorial-scheduler.h"
#include "session-command-adapter.h"
#include <optional>
#include <string>
#include <utility>

// Presentation-thread only. The caller supplies authoritative pause/hiring
// inputs and a session-global monotonic id shared with every command producer.
class ThreadTutorialController {
  public:
    using Json = nlohmann::json;
    using S = TutorialScheduler;
    enum class Dispatch { userAdmitted, admitted, none, rejected, busy, invalid, uncertain, closed };
    enum class Delivery { ready, retryProfile, outcomePending, failed };

  private:
    std::uint64_t session_;
    TutorialPresentation &reading_;
    GuideTutorialEffectsConsumer effects_;
    TutorialScheduler scheduler_;
    std::optional<std::uint64_t> flight_;
    std::optional<TutorialEffectsConsumer::Outcome> outcome_;
    bool closed_ = false, uncertain_ = false;

  public:
    ThreadTutorialController(std::uint64_t session, std::string language, TutorialPresentation &reading,
                             TutorialFlow &flow)
        : session_(session), reading_(reading), effects_(session, std::move(language), reading, flow),
          scheduler_(session, reading, flow, effects_.tutorial()) {}
    void tool(std::string value) {
        if (!closed_)
            effects_.guide().setTool(std::move(value));
    }
    void invalidateGuide() {
        if (!closed_)
            effects_.guide().invalidate();
    }
    const std::optional<GuideTarget> &guideTarget() { return effects_.guide().target(); }
    bool queueDismiss(const TutorialDismiss &ticket) { return !closed_ && scheduler_.queue(ticket); }
    void cancelUnsent() { scheduler_.cancelUnsent(); }
    std::optional<TutorialEffectsConsumer::Outcome> takeOutcome() {
        return std::exchange(outcome_, std::nullopt);
    }
    bool adopt(ResponseEffects::Batch &&batch) { return effects_.adopt(std::move(batch)); }
    const ResponseEffects::Batch *batch() const { return effects_.batch(); }
    bool released(std::uint64_t session, std::uint64_t seq) { return effects_.released(session, seq); }
    bool uncertain() const { return uncertain_ || scheduler_.uncertain(); }
    // userCommand is retained by the caller until userAdmitted. An admitted tutorial action leaves it
    // pending. The clock's advance is owned by SessionThread; this controller never sends an advance itself.
    template <class Thread>
    Dispatch dispatch(Thread &thread, std::uint64_t id, S::Inputs inputs,
                      const std::optional<Json> &userCommand = {}) {
        if (closed_)
            return Dispatch::closed;
        if (uncertain())
            return Dispatch::uncertain;
        if (!id || (userCommand && (!userCommand->is_object() || !userCommand->contains("action") ||
                                    !userCommand->at("action").is_string())))
            return Dispatch::invalid;
        if (flight_ || outcome_ || effects_.guide().pending() || effects_.batch())
            return Dispatch::busy;
        if (userCommand && userCommand->at("action").get_ref<const std::string &>().rfind("tutorial", 0) == 0)
            return Dispatch::invalid;
        inputs.command = bool(userCommand);
        inputs.hiringCommand = userCommand && userCommand->at("action") == "hire";
        inputs.advance = false;
        auto decision = scheduler_.choose(inputs);
        if (decision.kind == S::Kind::None) {
            if (userCommand || inputs.hiring || inputs.transportBusy)
                return Dispatch::none;
            try {
                auto r = effects_.guide().offer(thread, id);
                using O = GuideEffectsConsumer::Offer;
                if (r == O::admitted)
                    return Dispatch::admitted;
                if (r == O::rejected)
                    return Dispatch::rejected;
                if (r == O::busy)
                    return Dispatch::busy;
                if (r == O::closed)
                    return Dispatch::closed;
                return Dispatch::none;
            } catch (...) {
                uncertain_ = true;
                return Dispatch::uncertain;
            }
        }
        Json payload;
        if (decision.kind == S::Kind::Command) {
            if (!userCommand)
                return Dispatch::invalid;
            payload = *userCommand;
        } else {
            auto prepared = SessionCommandAdapter::tutorial(session_, id, decision, reading_);
            if (!prepared.command)
                return Dispatch::invalid;
            payload = std::move(prepared.command->payload);
        }
        auto admitted =
            scheduler_.admit(decision, id, [&](const auto &, auto n) { return thread.command(n, payload); });
        if (admitted == S::Admission::accepted) {
            flight_ = id;
            if (decision.kind == S::Kind::Command && payload.value("action", std::string{}) != "save")
                effects_.guide().invalidate();
            return decision.kind == S::Kind::Command ? Dispatch::userAdmitted : Dispatch::admitted;
        }
        if (admitted == S::Admission::notAccepted)
            return Dispatch::rejected;
        if (admitted == S::Admission::unknown) {
            uncertain_ = true;
            return Dispatch::uncertain;
        }
        return admitted == S::Admission::busy ? Dispatch::busy : Dispatch::invalid;
    }
    Delivery apply(const TutorialEffectsConsumer::Persist &persist) {
        auto result = effects_.apply(persist);
        using E = GuideTutorialEffectsConsumer::Status;
        if (result.status == E::retryProfile)
            return Delivery::retryProfile;
        if (result.status == E::outcomePending)
            return Delivery::outcomePending;
        if (result.status != E::ready)
            return Delivery::failed;
        auto pendingOutcome = effects_.tutorial().takeOutcome();
        if (pendingOutcome) {
            if (outcome_) {
                uncertain_ = true;
                return Delivery::failed;
            }
            outcome_ = std::move(pendingOutcome);
        }
        const auto *b = effects_.batch();
        if (flight_ && b && b->session == session_ && b->requestId == "cmd:" + std::to_string(*flight_)) {
            if (!scheduler_.complete(session_, *flight_, false, {})) {
                uncertain_ = true;
                return Delivery::failed;
            }
            flight_.reset();
        }
        if (effects_.tutorial().closed()) {
            scheduler_.cancelUnsent();
            closed_ = true;
        }
        return Delivery::ready;
    }
};
