#pragma once
#include "guide-effects-consumer.h"
#include "tutorial-effects-consumer.h"
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>

// Presentation-thread coordinator; the owner of the queue retains and acks
// the batch only after all other consumers have also finished successfully.
class GuideTutorialEffectsConsumer {
  public:
    enum class Status { ready, retryProfile, outcomePending, guideError, tutorialError };
    struct Result {
        Status status;
        GuideEffectsConsumer::Apply guide;
        TutorialEffectsConsumer::Status tutorial;
    };

  private:
    struct Work {
        ResponseEffects::Batch batch;
        bool guideDone = false, tutorialDone = false;
        GuideEffectsConsumer::Apply guide = GuideEffectsConsumer::Apply::applied;
        TutorialEffectsConsumer::Status tutorial = TutorialEffectsConsumer::Status::applied;
    };
    GuideEffectsConsumer guide_;
    TutorialEffectsConsumer tutorial_;
    std::optional<Work> work_;

  public:
    GuideTutorialEffectsConsumer(std::uint64_t session, std::string language, TutorialPresentation &reading,
                                 TutorialFlow &flow)
        : guide_(session), tutorial_(session, std::move(language), reading, flow) {}
    GuideTutorialEffectsConsumer(const GuideTutorialEffectsConsumer &) = delete;
    GuideTutorialEffectsConsumer &operator=(const GuideTutorialEffectsConsumer &) = delete;
    GuideEffectsConsumer &guide() { return guide_; }
    TutorialEffectsConsumer &tutorial() { return tutorial_; }
    // On failure the argument is untouched; on success this object owns the batch.
    bool adopt(ResponseEffects::Batch &&batch) {
        if (work_)
            return false;
        work_.emplace(Work{std::move(batch)});
        return true;
    }
    const ResponseEffects::Batch *batch() const noexcept { return work_ ? &work_->batch : nullptr; }
    Result apply(const TutorialEffectsConsumer::Persist &persist) {
        if (!work_)
            throw std::logic_error("no owned effects batch");
        auto &w = *work_;
        const auto &batch = w.batch;
        if (!w.guideDone) {
            w.guide = guide_.apply(batch);
            using G = GuideEffectsConsumer::Apply;
            if (w.guide != G::applied && w.guide != G::stale && w.guide != G::duplicate)
                return {Status::guideError, w.guide, w.tutorial};
            w.guideDone = true;
        }
        if (!w.tutorialDone) {
            w.tutorial = tutorial_.apply(batch, persist);
            using T = TutorialEffectsConsumer::Status;
            if (w.tutorial == T::profileFailed)
                return {Status::retryProfile, w.guide, w.tutorial};
            if (w.tutorial == T::outcomePending)
                return {Status::outcomePending, w.guide, w.tutorial};
            if (w.tutorial != T::applied && w.tutorial != T::duplicate)
                return {Status::tutorialError, w.guide, w.tutorial};
            w.tutorialDone = true;
        }
        return {Status::ready, w.guide, w.tutorial};
    }
    // Call only after the external queue owner successfully acknowledges this batch.
    bool released(std::uint64_t session, std::uint64_t sequence) {
        if (!work_ || !work_->guideDone || !work_->tutorialDone || work_->batch.session != session ||
            work_->batch.sequence != sequence)
            return false;
        work_.reset();
        return true;
    }
};
