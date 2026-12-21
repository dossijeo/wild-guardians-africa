#pragma once
#include <SDL3/SDL.h>
#include <cmath>

inline bool mediaVoiceMayStart(bool leaving, bool started, bool suspended, float elapsed,
                               float fade = 0.319f) {
    return !leaving && !started && !suspended && elapsed >= fade;
}

// Physical mouse coordinates; SDL finger coordinates are normalized.
struct MediaPointer {
    int pressed = 0;
    bool touch = false;
    Uint64 pointerId = 0, touchId = 0;
    float downX = 0, downY = 0;
    void cancel() { pressed = 0; }
    static int hit(float x, float y, int w, int h) {
        if (y < h - 55 || y > h - 13)
            return 0;
        if (x >= w - 150 && x <= w - 10)
            return 2;
        if (x >= w - 305 && x <= w - 160)
            return 1;
        return 0;
    }
    int event(const SDL_Event &ev, int w, int h) {
        if (ev.type == SDL_EVENT_WINDOW_FOCUS_LOST || ev.type == SDL_EVENT_FINGER_CANCELED)
            cancel();
        const bool md = ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN && ev.button.button == SDL_BUTTON_LEFT &&
                        ev.button.which != SDL_TOUCH_MOUSEID;
        const bool mu = ev.type == SDL_EVENT_MOUSE_BUTTON_UP && ev.button.button == SDL_BUTTON_LEFT &&
                        ev.button.which != SDL_TOUCH_MOUSEID;
        const bool fd = ev.type == SDL_EVENT_FINGER_DOWN, fu = ev.type == SDL_EVENT_FINGER_UP;
        if (md || fd) {
            float x = fd ? ev.tfinger.x * w : ev.button.x, y = fd ? ev.tfinger.y * h : ev.button.y;
            if (!pressed) {
                pressed = hit(x, y, w, h);
                touch = fd;
                downX = x;
                downY = y;
                pointerId = fd ? ev.tfinger.fingerID : ev.button.which;
                touchId = fd ? ev.tfinger.touchID : 0;
            }
        }
        if (pressed && ((ev.type == SDL_EVENT_MOUSE_MOTION && !touch && ev.motion.which == pointerId) ||
                        (ev.type == SDL_EVENT_FINGER_MOTION && touch && ev.tfinger.fingerID == pointerId &&
                         ev.tfinger.touchID == touchId))) {
            float x = touch ? ev.tfinger.x * w : ev.motion.x, y = touch ? ev.tfinger.y * h : ev.motion.y;
            if (std::hypot(x - downX, y - downY) > 12.f)
                cancel();
        }
        if (pressed && ((mu && !touch && ev.button.which == pointerId) ||
                        (fu && touch && ev.tfinger.fingerID == pointerId && ev.tfinger.touchID == touchId))) {
            float x = fu ? ev.tfinger.x * w : ev.button.x, y = fu ? ev.tfinger.y * h : ev.button.y;
            int chosen = hit(x, y, w, h);
            bool valid = chosen == pressed && std::hypot(x - downX, y - downY) <= 12.f;
            cancel();
            return valid ? chosen : 0;
        }
        return 0;
    }
};
