#include "media-pointer.h"
#include <cstdio>
#include <cstdlib>
void check(bool value, const char *name) {
    if (!value) {
        std::fprintf(stderr, "FAIL %s\n", name);
        std::exit(1);
    }
}
SDL_Event mouse(Uint32 type, float x, float y) {
    SDL_Event e{};
    e.type = type;
    if (type == SDL_EVENT_MOUSE_MOTION) {
        e.motion.x = x;
        e.motion.y = y;
        e.motion.which = 1;
    } else {
        e.button.x = x;
        e.button.y = y;
        e.button.which = 1;
        e.button.button = SDL_BUTTON_LEFT;
    }
    return e;
}
SDL_Event finger(Uint32 type, float x, float y, Sint64 id = 1) {
    SDL_Event e{};
    e.type = type;
    e.tfinger.x = x;
    e.tfinger.y = y;
    e.tfinger.fingerID = id;
    e.tfinger.touchID = 2;
    return e;
}
int main() {
    MediaPointer p;
    constexpr int w = 800, h = 600;
    check(!p.event(mouse(SDL_EVENT_MOUSE_MOTION, 570, 565), w, h), "motion never activates");
    check(!p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565), w, h), "up without down");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 200, 200), w, h);
    check(!p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565), w, h), "outside to inside");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 570, 565), w, h);
    check(p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565), w, h) == 1, "next tap");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 570, 565), w, h);
    p.event(mouse(SDL_EVENT_MOUSE_MOTION, 590, 565), w, h);
    check(!p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565), w, h), "drag rejected");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 720, 565), w, h);
    check(p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 720, 565), w, h) == 2, "skip tap");
    p.event(finger(SDL_EVENT_FINGER_DOWN, 570.f / w, 565.f / h), w, h);
    check(!p.event(finger(SDL_EVENT_FINGER_UP, 570.f / w, 565.f / h, 3), w, h), "wrong finger");
    check(p.event(finger(SDL_EVENT_FINGER_UP, 570.f / w, 565.f / h), w, h) == 1, "finger tap");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 570, 565), w, h);
    SDL_Event lost{};
    lost.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    p.event(lost, w, h);
    check(!p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565), w, h), "focus cancels");
    check(!mediaVoiceMayStart(true, false, false, .35f), "next during fade must not start old voice");
    check(!mediaVoiceMayStart(false, false, false, .2f), "not before fade");
    check(mediaVoiceMayStart(false, false, false, .32f), "start after fade");
    check(!mediaVoiceMayStart(false, true, false, 1.f), "no restart");
    check(!mediaVoiceMayStart(false, false, true, 1.f), "suspended");
    std::puts("media input and early voice OK");
}
