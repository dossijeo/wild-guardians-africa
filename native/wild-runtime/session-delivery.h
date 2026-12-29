#pragma once
#include "thread-tutorial-controller.h"
#include "audio-effects-consumer.h"
#include <cstdint>
#include <functional>
#include <optional>
#include <stdexcept>

// Presentation-thread only. Results may retain partial progress on false,
// but must never repeat an already committed operation on retry.
class SessionDelivery {
  public:
    enum class Status { empty, retry, ready, terminal, error };
    SessionDelivery(std::uint64_t session, ThreadTutorialController &tutorial, AudioEffectsConsumer &audio)
        : session_(session), tutorial_(tutorial), audio_(audio) {
        if (!session)
            throw std::invalid_argument("delivery session");
    }
    using MusicSink = std::function<void(const nlohmann::json &, std::uint64_t)>;
    using FeedbackSink = std::function<void(const nlohmann::json &)>;
    void feedbackSink(FeedbackSink sink) { feedbackSink_ = std::move(sink); }
    void musicSink(MusicSink sink) { musicSink_ = std::move(sink); }
    std::optional<TutorialEffectsConsumer::Outcome> takeOutcome() {
        return source_ || failed_ ? std::nullopt : tutorial_.takeOutcome();
    }
    // A slow frame can catch up on ordinary advances. Stop immediately after
    // any batch that may need the host to react, without skipping its outcome.
    // At 5x, a 100 ms frame can accumulate ceil(.5 / .032) advances.
    // Bound work by both this ceiling and what was already waiting on entry.
    static constexpr unsigned frameLimit = 16;
    template <class AudioSink, class Results>
    Status pumpFrame(ResponseEffects &queue, double listenerX, double listenerZ, AudioSink &sound,
                     const TutorialEffectsConsumer::Persist &persist, Results &results) {
        const auto waiting = queue.pending();
        for (unsigned n = 1;; ++n) {
            const auto status = pump(queue, listenerX, listenerZ, sound, persist, results);
            if (status != Status::ready || !canContinue_ || n == frameLimit || n >= waiting)
                return status;
        }
    }
    template <class AudioSink, class Results>
    Status pump(ResponseEffects &queue, double listenerX, double listenerZ, AudioSink &sound,
                const TutorialEffectsConsumer::Persist &persist, Results &results) {
        if (failed_ || terminal_)
            return failed_ ? Status::error : Status::terminal;
        try {
            if (source_ && source_ != &queue) {
                failed_ = true;
                return Status::error;
            }
            if (!source_) {
                if (tutorial_.batch()) {
                    failed_ = true;
                    return Status::error;
                }
                auto batch = queue.take(session_);
                if (!batch)
                    return Status::empty;
                if (batch->session != session_ || !tutorial_.adopt(std::move(*batch))) {
                    failed_ = true;
                    return Status::error;
                }
                source_ = &queue;
            }
            const auto *batch = tutorial_.batch();
            if (!batch || batch->session != session_) {
                failed_ = true;
                return Status::error;
            }
            if (!musicDone_) {
                // Mark before invocation: a throwing consumer may have committed.
                musicDone_ = true;
                for (const auto &event : batch->events)
                    if (event.at("type") == "music" && musicSink_)
                        musicSink_(event.at("value"), session_);
                    else if (event.at("type") == "hudFeedback" && feedbackSink_)
                        feedbackSink_(event.at("value"));
            }
            if (!audioDone_) {
                const auto r = audio_.apply(*batch, listenerX, listenerZ, sound);
                if (r.status != AudioEffectsConsumer::Status::applied) {
                    failed_ = true;
                    return Status::error;
                }
                audioDone_ = true;
            }
            if (!tutorialDone_) {
                auto r = tutorial_.apply(persist);
                if (r == ThreadTutorialController::Delivery::retryProfile ||
                    r == ThreadTutorialController::Delivery::outcomePending)
                    return Status::retry;
                if (r != ThreadTutorialController::Delivery::ready) {
                    failed_ = true;
                    return Status::error;
                }
                tutorialDone_ = true;
            }
            if (!results.apply(*batch))
                return Status::retry;
            bool closing = false;
            canContinue_ = batch->action == "advance";
            for (const auto &event : batch->events) {
                const auto &type = event.at("type");
                if (type == "sessionClosed")
                    closing = true;
                if (type != "advanceAck" && type != "cue" && type != "waterAudio" && type != "sowAudio" &&
                    type != "harvestAudio" && type != "music" && type != "hudFeedback")
                    canContinue_ = false;
            }
            const auto sequence = batch->sequence;
            if (!queue.ack(session_, sequence) || !tutorial_.released(session_, sequence)) {
                failed_ = true;
                return Status::error;
            }
            audioDone_ = tutorialDone_ = musicDone_ = false;
            source_ = nullptr;
            if (closing) {
                terminal_ = true;
                return Status::terminal;
            }
            return Status::ready;
        } catch (...) {
            // A throwing sink may have committed; never call it again speculatively.
            failed_ = true;
            return Status::error;
        }
    }

  private:
    std::uint64_t session_;
    ThreadTutorialController &tutorial_;
    AudioEffectsConsumer &audio_;
    const ResponseEffects *source_ = nullptr;
    MusicSink musicSink_;
    FeedbackSink feedbackSink_;
    bool musicDone_ = false, audioDone_ = false, tutorialDone_ = false;
    bool failed_ = false, terminal_ = false, canContinue_ = false;
};
