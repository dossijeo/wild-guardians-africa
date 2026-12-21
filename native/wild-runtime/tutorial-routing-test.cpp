#include "world-controls.h"
#include "tutorial-routing.h"
#include <iostream>
float WorldFrame::heightAt(float, float) const { return 0; }
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << '\n';                                                              \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
static bool overlap(TutorialPanelRect a, float x, float y, float w, float h) {
    return a.x < x + w && x < a.x + a.w && a.y < y + h && y < a.y + a.h;
}
int main() {
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        WorldFrame frame;
        Campaign campaign;
        Preferences pref;
        WorldControls controls;
        controls.open(frame, campaign, pref);
        controls.resize(size.first, size.second);
        controls.live.active = true;
        TutorialPresentation p;
        p.apply(TutorialView{"basic.center", "", "es", "Construye un centro", true});
        TutorialRouting router(p);
        router.panel().resize(size.first, size.second);
        auto rect = router.panel().panel();
        auto button = router.panel().button();
        const float W = float(size.first), H = float(size.second);
        bool portrait = H > W * 1.08f;
        float aw = portrait ? std::clamp(W * .20f, 60.f, 82.f) : std::clamp(W * .15f, 96.f, 128.f),
              ah = portrait ? aw / .715f : aw / 2.17f;
        float top = std::max(72.f, std::min((H - 4 * ah - 12) * .5f, H - 4 * ah - 12 - 60));
        CHECK(!overlap(rect, W - 56, 8, 48, 48));
        for (int i = 0; i < 4; i++)
            CHECK(!overlap(rect, W - aw - 10, top + i * (ah + 4), aw, ah));
        CHECK(!overlap(rect, W / 2 - 72, H - 54, 144, 44));
        CHECK(!overlap(rect, W / 2 - 72, H - 110, 144, 46));
        std::optional<TutorialDismiss> req;
        SDL_Event d{};
        d.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
        d.button.button = SDL_BUTTON_LEFT;
        d.button.x = button.x + 10;
        d.button.y = button.y + 10;
        CHECK(router.event(d, size.first, size.second, true, req));
        SDL_Event lost{};
        lost.type = SDL_EVENT_WINDOW_FOCUS_LOST;
        CHECK(!router.event(lost, size.first, size.second, true, req));
        d.type = SDL_EVENT_MOUSE_BUTTON_UP;
        CHECK(!router.event(d, size.first, size.second, true, req));
        CHECK(!req);
        SDL_Event key{};
        key.type = SDL_EVENT_KEY_DOWN;
        key.key.key = SDLK_SPACE;
        CHECK(!router.event(key, size.first, size.second, true, req));
        key.key.key = SDLK_F6;
        CHECK(router.event(key, size.first, size.second, true, req));
        key.key.key = SDLK_RETURN;
        CHECK(router.event(key, size.first, size.second, true, req));
        CHECK(req && p.waiting());
        CHECK(p.view());
        CHECK(p.resolved(req->ticket));
        router.cancel();
        req.reset();
        SDL_Event touch{};
        touch.type = SDL_EVENT_FINGER_DOWN;
        touch.tfinger.fingerID = 3;
        touch.tfinger.x = (button.x + 10) / W;
        touch.tfinger.y = (button.y + 10) / H;
        CHECK(router.event(touch, size.first, size.second, true, req));
        touch.type = SDL_EVENT_FINGER_UP;
        CHECK(router.event(touch, size.first, size.second, true, req));
        CHECK(req);
        router.cancel();
        req.reset();
        CHECK(!router.event(key, size.first, size.second, false, req));
        SDL_Event esc{};
        esc.type = SDL_EVENT_KEY_DOWN;
        esc.key.key = SDLK_ESCAPE;
        CHECK(!router.event(esc, size.first, size.second, true, req));
        controls.event(esc);
        CHECK(controls.bloqueaReloj());
        controls.live.hiring = true;
        CHECK(controls.bloqueaReloj());
    }
    std::cout << "routing and HUD geometry passed\n";
}
