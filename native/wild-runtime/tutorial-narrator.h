#pragma once
#include "tutorial-guardian-gestures.h"
#include "tutorial-presentation.h"
#include "tutorial-voice.h"
#ifdef WILD_GUARDIAN_FACE_BANK
#include "guardian-face-sample.h"
#endif
#include <SDL3/SDL.h>
#include <cmath>
#include <cstdint>
#include <optional>
#include <string>

struct TutorialVoiceFinished {
    std::string id, variant, language;
    std::uint64_t generation;
};

// UI-thread coordinator. The host owns the voice and presentation and decides
// whether a completion should lead to an authority request.
class TutorialNarrator {
    struct Key {
        std::string id, variant, language;
        bool operator==(const Key &b) const {
            return id == b.id && variant == b.variant && language == b.language;
        }
    };
    TutorialVoice &voice_;
    std::optional<Key> active_, suppressed_;
    std::uint64_t generation_ = 0;
    bool closed_ = false;
    bool audible_ = false;
    std::optional<TutorialVoice::Observation> observation_;
    static Key key(const TutorialView &v) { return {v.id, v.variant, v.language}; }

  public:
    explicit TutorialNarrator(TutorialVoice &voice) : voice_(voice) {}
    ~TutorialNarrator() { close(); }
    TutorialNarrator(const TutorialNarrator &) = delete;
    TutorialNarrator &operator=(const TutorialNarrator &) = delete;
    // Invoke immediately on the user's continue gesture, before submitting it;
    // even an already pending or rejected authority request must stop the clip.
    void manualAdvance(const TutorialPresentation &presentation) {
        if (closed_)
            return;
        if (presentation.view())
            suppressed_ = key(*presentation.view());
        if (active_ && SDL_getenv("WG_FRAME_TRACE"))
            SDL_Log("WG_TUTORIAL interrupt=%s", active_->id.c_str());
        voice_.interrupt();
        active_.reset();
        observation_.reset();
        audible_ = false;
        generation_ = 0;
    }
    std::optional<TutorialVoiceFinished> sync(TutorialPresentation &presentation, bool visible, bool focused,
                                              bool audioAvailable, float gain) {
        if (closed_)
            return std::nullopt;
        const bool paused = !visible || !focused;
        observation_.reset();
        audible_ = !paused && audioAvailable && std::isfinite(gain) && gain > 0;
        voice_.volume(gain);
        voice_.suspend(paused);
        const auto &view = presentation.view();
        if (!view) {
            if (active_) {
                voice_.interrupt();
                active_.reset();
                generation_ = 0;
            }
            suppressed_.reset();
            return std::nullopt;
        }
        const Key current = key(*view);
        if (suppressed_ && !(*suppressed_ == current))
            suppressed_.reset();
        if (active_ && !(*active_ == current)) {
            voice_.interrupt();
            active_.reset();
            generation_ = 0;
        }
        if (!visible)
            return std::nullopt;
        if (!active_ && !suppressed_ && audioAvailable && std::isfinite(gain) && gain > 0) {
            const auto generation = presentation.beginVoice(true);
            if (generation) {
                generation_ = generation;
                active_ = current;
                voice_.start(current.id, current.variant, current.language, generation);
                if (SDL_getenv("WG_FRAME_TRACE"))
                    SDL_Log("WG_TUTORIAL voice=%s", current.id.c_str());
            }
        }
        if (!active_)
            return std::nullopt;
        const auto observation = voice_.poll();
        if (observation.generation == generation_)
            observation_ = observation;
        if (observation.status == TutorialVoice::Status::unavailable) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Tutorial: %s", observation.error.c_str());
            active_.reset();
            observation_.reset();
            audible_ = false;
            return std::nullopt;
        }
        if (!paused && observation.status == TutorialVoice::Status::ended &&
            observation.generation == generation_ && presentation.voiceEnded(generation_)) {
            TutorialVoiceFinished result{current.id, current.variant, current.language, generation_};
            active_.reset();
            observation_.reset();
            audible_ = false;
            generation_ = 0;
            return result;
        }
        return std::nullopt;
    }
  private:
    bool canAnimate() const {
        return !closed_ && active_ && audible_ && observation_ &&
               observation_->status == TutorialVoice::Status::playing &&
               observation_->generation == generation_ && observation_->language == active_->language &&
               !observation_->voiceId.empty();
    }
  public:
    // Uses the cached observation from sync; never polls the voice here.
    std::optional<GuardianGestureSample> gesture(const GuardianGestureBank &bank, double visualTime,
                                                 bool reduced) const {
        if (!canAnimate())
            return std::nullopt;
        return bank.sample(observation_->voiceId, observation_->language, visualTime,
                           observation_->playedSeconds, true, reduced);
    }
#ifdef WILD_GUARDIAN_FACE_BANK
    // Reuses the same observation cached by sync; no additional audio poll.
    std::optional<GuardianFaceFrame> face(const GuardianFaceUnit &unit, double visualTime,
                                          bool reduced) const {
        if (!canAnimate())
            return std::nullopt;
        return unit.sample(observation_->voiceId, observation_->language, observation_->playedSeconds,
                           visualTime, true, false, false, reduced);
    }
#endif
    void close() {
        if (closed_)
            return;
        closed_ = true;
        observation_.reset();
        audible_ = false;
        voice_.interrupt();
        active_.reset();
        suppressed_.reset();
        generation_ = 0;
    }
};
