#pragma once
#include "defense-sound.h"
#include "water-sound.h"
#include <algorithm>
#include <cmath>
#include <optional>
#include <string>

// Presentation-thread adapter. The owner retains both resources and outlives this adapter.
// Calls never acknowledge a batch; close() ends the session but not the final SDL lifetime.
class SessionSound {
  public:
    SessionSound(DefenseSound &effects, std::optional<WaterSound> &field)
        : effects_(effects), field_(field) {}
    SessionSound(const SessionSound &) = delete;
    SessionSound &operator=(const SessionSound &) = delete;
    // A new session calls open once; repeated calls update SFX gain on existing resources.
    void open(float gain) {
        gain_ = std::isfinite(gain) ? std::clamp(gain, 0.f, 1.f) : 0.f;
        const bool wasActive = active_;
        effects_.open(gain_);
        active_ = true;
        if (!wasActive)
            effects_.suspend(suspended_);
        if (ready_ && field_)
            field_->open(gain_);
    }
    void cue(const std::string &id) {
        if (active_)
            effects_.play(id);
    }
    void field(const std::string &kind, const std::string &worker, const std::string &task,
               const std::string &target, float attenuation) {
        if (!active_)
            return;
        const bool stop = kind == "can-stop" || kind == "plant-stop" || kind == "contact-stop";
        if (!std::isfinite(attenuation) || attenuation < 0 || attenuation > 1)
            return;
        // Stop remains valid while muted: otherwise a stale identity could restart on resume.
        if (!stop && gain_ <= 0)
            return;
        if (!ready_) {
            if (kind != "can-start" && kind != "plant-start" && kind != "contact-start")
                return;
            if (!field_)
                field_.emplace();
            field_->open(gain_);
            field_->suspend(suspended_ || fieldPaused_);
            ready_ = true;
        }
        if (field_)
            field_->play(kind, worker, task, target, attenuation);
    }
    // Local application suspend affects both; game/overlay pause affects only field voices.
    void suspend(bool paused) {
        if (suspended_ == paused)
            return;
        suspended_ = paused;
        effects_.suspend(paused);
        syncFieldPause();
    }
    void fieldPause(bool paused) {
        if (fieldPaused_ == paused)
            return;
        fieldPaused_ = paused;
        syncFieldPause();
    }
    void pump() {
        if (active_)
            effects_.pump();
    }
    void closeField() {
        if (ready_ && field_)
            field_->shutdown();
        ready_ = false;
    }
    bool fieldReady() const { return ready_; }
    void close() {
        if (!active_)
            return;
        active_ = false;
        effects_.close();
        closeField();
        fieldPaused_ = false;
    }

  private:
    void syncFieldPause() {
        if (ready_ && field_)
            field_->suspend(suspended_ || fieldPaused_);
    }
    DefenseSound &effects_;
    std::optional<WaterSound> &field_;
    bool ready_ = false;
    float gain_ = 0;
    bool active_ = false, suspended_ = false, fieldPaused_ = false;
};
