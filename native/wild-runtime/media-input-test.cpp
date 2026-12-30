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
void mobile(int w, int h, float density, SDL_Rect safe) {
    MediaPointer p;
    const float preferred = std::max({density, 1.f, std::min(safe.w / 616.f, safe.h / 408.f)});
    p.resize(w, h, safe, preferred);
    check(p.next.x >= safe.x && p.next.x + p.next.w < p.skip.x &&
          p.skip.x + p.skip.w <= safe.x + safe.w, "button columns inside safe area");
    check(!p.hit(p.next.x + p.next.w + 5 * p.scale, p.next.y + 2), "gap is inert");
    auto tap = [&](MediaPointer::Button b, int action) {
        check(b.h >= 48.f * density && b.y >= safe.y && b.y + b.h <= safe.y + safe.h, "safe touch height");
        const float x = b.x + b.w * .5f, y = b.y + b.h * .5f;
        p.event(finger(SDL_EVENT_FINGER_DOWN, x / w, y / h));
        check(!p.resize(w, h, safe, preferred), "stable layout keeps gesture");
        check(p.event(finger(SDL_EVENT_FINGER_UP, (x + 8 * density) / w, y / h)) == action, "tap with drift");
        p.event(finger(SDL_EVENT_FINGER_DOWN, x / w, y / h));
        p.event(finger(SDL_EVENT_FINGER_MOTION, (x + 14 * p.scale) / w, y / h));
        check(!p.event(finger(SDL_EVENT_FINGER_UP, x / w, y / h)), "drag cancelled");
        p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, x, y));
        check(p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, x, y)) == action, "mouse matches touch");
    };
    tap(p.next, 1);
    tap(p.skip, 2);
    p.event(finger(SDL_EVENT_FINGER_DOWN, (p.skip.x + 3) / w, (p.skip.y + 3) / h));
    check(p.pressed == 2, "skip held");
    p.resize(h, w, {0, 0, h, w}, density);
    check(!p.pressed, "rotation cancels");
}
int main() {
    mobile(2424, 1080, 2.625f, {0, 0, 2424, 1080});
    mobile(2400, 1080, 2.75f, {0, 0, 2400, 1080});
    mobile(2400, 1080, 2.75f, {90, 0, 2240, 1014});
    mobile(960, 540, 2.f, {16, 0, 944, 500});
    mobile(320, 568, 1.f, {0, 30, 320, 506});
    MediaPointer p;
    constexpr int w = 800, h = 600;
    p.resize(w, h, {0, 0, w, h}, 0);
    check(!p.event(mouse(SDL_EVENT_MOUSE_MOTION, 570, 565)), "motion never activates");
    check(!p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565)), "up without down");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 200, 200));
    check(!p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565)), "outside to inside");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 570, 565));
    check(p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565)) == 1, "next tap");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 570, 565));
    p.event(mouse(SDL_EVENT_MOUSE_MOTION, 590, 565));
    check(!p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565)), "drag rejected");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 720, 565));
    check(p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 720, 565)) == 2, "skip tap");
    p.event(finger(SDL_EVENT_FINGER_DOWN, 570.f / w, 565.f / h));
    check(!p.event(finger(SDL_EVENT_FINGER_UP, 570.f / w, 565.f / h, 3)), "wrong finger");
    check(p.event(finger(SDL_EVENT_FINGER_UP, 570.f / w, 565.f / h)) == 1, "finger tap");
    p.event(mouse(SDL_EVENT_MOUSE_BUTTON_DOWN, 570, 565));
    SDL_Event lost{};
    lost.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    p.event(lost);
    check(!p.event(mouse(SDL_EVENT_MOUSE_BUTTON_UP, 570, 565)), "focus cancels");
    check(!mediaVoiceMayStart(true, false, false, .35f), "next during fade must not start old voice");
    check(!mediaVoiceMayStart(false, false, false, .2f), "not before fade");
    check(mediaVoiceMayStart(false, false, false, .32f), "start after fade");
    check(!mediaVoiceMayStart(false, true, false, 1.f), "no restart");
    check(!mediaVoiceMayStart(false, false, true, 1.f), "suspended");
    std::puts("media input and early voice OK");
}
