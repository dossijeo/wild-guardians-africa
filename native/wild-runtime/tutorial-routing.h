#pragma once
#include "tutorial-panel.h"
// Routes only a gesture started inside the panel; F6 gives keyboard focus.
class TutorialRouting {
    TutorialPanel panel_;
    bool captured_ = false, touch_ = false, keyboard_ = false;
    SDL_FingerID finger_ = 0;
    std::string focusKey_;

  public:
    explicit TutorialRouting(TutorialPresentation &p) : panel_(p) {}
    TutorialPanel &panel() { return panel_; }
    void cancel() {
        captured_ = touch_ = keyboard_ = false;
        panel_.cancelPointer();
    }
    bool event(const SDL_Event &ev, int w, int h, bool visible, std::optional<TutorialDismiss> &request) {
        panel_.resize(w, h, panel_.dock());
        const auto key = panel_.identity();
        if (key != focusKey_) {
            cancel();
            focusKey_ = key;
        }
        if (!visible || !panel_.hasReading()) {
            cancel();
            return false;
        }
        if (ev.type == SDL_EVENT_WINDOW_FOCUS_LOST) {
            cancel();
            return false;
        }
        if (ev.type == SDL_EVENT_KEY_DOWN && !ev.key.repeat && ev.key.key == SDLK_F6) {
            keyboard_ = !keyboard_;
            return true;
        }
        if (ev.type == SDL_EVENT_KEY_DOWN && ev.key.key == SDLK_ESCAPE)
            keyboard_ = false;
        if (keyboard_ && ev.type == SDL_EVENT_KEY_DOWN &&
            (ev.key.key == SDLK_RETURN || ev.key.key == SDLK_SPACE ||
             (ev.key.key == SDLK_S && panel_.canSkip()))) {
            request = panel_.event(ev);
            return true;
        }
        const auto box = panel_.panel();
        if (ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN && ev.button.button == SDL_BUTTON_LEFT && !captured_) {
            if (!box.contains(ev.button.x, ev.button.y))
                return false;
            captured_ = true;
            touch_ = false;
            keyboard_ = false;
            request = panel_.event(ev);
            return true;
        }
        if (ev.type == SDL_EVENT_FINGER_DOWN && !captured_) {
            if (!box.contains(ev.tfinger.x * w, ev.tfinger.y * h))
                return false;
            captured_ = touch_ = true;
            finger_ = ev.tfinger.fingerID;
            keyboard_ = false;
            request = panel_.event(ev);
            return true;
        }
        if (!captured_)
            return false;
        if (touch_) {
            if ((ev.type == SDL_EVENT_FINGER_MOTION || ev.type == SDL_EVENT_FINGER_UP ||
                 ev.type == SDL_EVENT_FINGER_CANCELED) &&
                ev.tfinger.fingerID == finger_) {
                request = panel_.event(ev);
                if (ev.type != SDL_EVENT_FINGER_MOTION)
                    captured_ = touch_ = false;
                return true;
            }
            if (ev.type == SDL_EVENT_FINGER_DOWN || ev.type == SDL_EVENT_FINGER_MOTION ||
                ev.type == SDL_EVENT_FINGER_UP || ev.type == SDL_EVENT_FINGER_CANCELED)
                return true;
        } else if (ev.type == SDL_EVENT_MOUSE_MOTION ||
                   (ev.type == SDL_EVENT_MOUSE_BUTTON_UP && ev.button.button == SDL_BUTTON_LEFT)) {
            request = panel_.event(ev);
            if (ev.type == SDL_EVENT_MOUSE_BUTTON_UP)
                captured_ = false;
            return true;
        }
        return false;
    }
};
