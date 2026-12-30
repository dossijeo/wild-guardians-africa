#pragma once
#include <SDL3/SDL.h>
#include <algorithm>
#include <cmath>

inline bool mediaVoiceMayStart(bool leaving, bool started, bool suspended, float elapsed,
                               float fade = 0.319f) {
    return !leaving && !started && !suspended && elapsed >= fade;
}

// Physical mouse coordinates; SDL finger coordinates are normalized.
struct MediaPointer {
    struct Button {
        float x, y, w, h;
        bool contains(float px, float py) const {
            return px >= x && px <= x + w && py >= y && py <= y + h;
        }
    };
    Button next{}, skip{};
    SDL_Rect safe{};
    float scale = 1;
    int width = 0, height = 0;
    int pressed = 0;
    bool touch = false;
    Uint64 pointerId = 0, touchId = 0;
    float downX = 0, downY = 0;
    void cancel() { pressed = 0; }
    // Both drawing and hit testing use these physical rectangles. A zero
    // preferred scale keeps the original desktop sizes and margins.
    bool resize(int w, int h, SDL_Rect area, float preferred) {
        const bool mobile = preferred > 0;
        const float unit = mobile ? std::min({preferred, area.w / 292.f, area.h / 240.f}) : 1.f;
        if (width == w && height == h && scale == unit && safe.x == area.x && safe.y == area.y &&
            safe.w == area.w && safe.h == area.h) return false;
        cancel();
        width = w;
        height = h;
        safe = area;
        scale = unit;
        const float edge = mobile ? (area.w > 2 * area.h ? 36.f : 12.f) * unit : 10.f;
        const float right = area.x + area.w - edge;
        const float bottom = area.y + area.h - (mobile ? 12.f * unit : 13.f);
        const float bh = mobile ? 48.f * unit : 42.f;
        const float sw = mobile ? 112.f * unit : 140.f, nw = mobile ? 126.f * unit : 145.f;
        skip = {right - sw, bottom - bh, sw, bh};
        next = {skip.x - 10.f * unit - nw, bottom - bh, nw, bh};
        return true;
    }
    int hit(float x, float y) const {
        return next.contains(x, y) ? 1 : skip.contains(x, y) ? 2 : 0;
    }
    int event(const SDL_Event &ev) {
        if (!width || !height) return 0;
        const int w = width, h = height;
        if (ev.type == SDL_EVENT_WINDOW_FOCUS_LOST || ev.type == SDL_EVENT_FINGER_CANCELED ||
            ev.type == SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED || ev.type == SDL_EVENT_WINDOW_SAFE_AREA_CHANGED)
            cancel();
        const bool md = ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN && ev.button.button == SDL_BUTTON_LEFT &&
                        ev.button.which != SDL_TOUCH_MOUSEID;
        const bool mu = ev.type == SDL_EVENT_MOUSE_BUTTON_UP && ev.button.button == SDL_BUTTON_LEFT &&
                        ev.button.which != SDL_TOUCH_MOUSEID;
        const bool fd = ev.type == SDL_EVENT_FINGER_DOWN, fu = ev.type == SDL_EVENT_FINGER_UP;
        if (md || fd) {
            float x = fd ? ev.tfinger.x * w : ev.button.x, y = fd ? ev.tfinger.y * h : ev.button.y;
            if (!pressed) {
                pressed = hit(x, y);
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
            if (std::hypot(x - downX, y - downY) > 12.f * scale)
                cancel();
        }
        if (pressed && ((mu && !touch && ev.button.which == pointerId) ||
                        (fu && touch && ev.tfinger.fingerID == pointerId && ev.tfinger.touchID == touchId))) {
            float x = fu ? ev.tfinger.x * w : ev.button.x, y = fu ? ev.tfinger.y * h : ev.button.y;
            int chosen = hit(x, y);
            bool valid = chosen == pressed && std::hypot(x - downX, y - downY) <= 12.f * scale;
            cancel();
            return valid ? chosen : 0;
        }
        return 0;
    }
};
