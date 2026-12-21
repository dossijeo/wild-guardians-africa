#include "tutorial-routing.h"
#include <iostream>
#include <vector>
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << " line=" << __LINE__ << '\n';                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
static bool inside(TutorialPanelRect r, float x, float y) { return r.contains(x, y); }
int main() {
    for (auto size : {std::pair<int, int>{740, 360}, {390, 844}, {1280, 720}}) {
        TutorialPresentation p;
        TutorialView v{"basic.introduction", "", "es", std::string(320, 'a'), true, false};
        p.apply(v);
        TutorialRouting route(p);
        route.panel().resize(size.first, size.second);
        auto rect = route.panel().panel();
        CHECK(!inside(rect, size.first * .5f, size.second * .5f));
        CHECK(!route.panel().canSkip());
        CHECK(!p.dismiss(false, true));
        v.canSkip = true;
        v.text =
            "Esta tierra es mi hogar y te enseñaré a cuidar el poblado y sus cultivos con toda tu comunidad.";
        p.apply(v);
        WildUI ui;
        route.panel().draw(ui);
        auto skip = route.panel().skipButton(), next = route.panel().button();
        CHECK(skip.x + skip.w <= next.x);
        CHECK(skip.w >= 60 && skip.h >= 40);
        CHECK(next.w >= 60 && next.h >= 40);
        std::optional<TutorialDismiss> req;
        SDL_Event k{};
        k.type = SDL_EVENT_KEY_DOWN;
        k.key.key = SDLK_F6;
        CHECK(route.event(k, size.first, size.second, true, req));
        k.key.key = SDLK_S;
        CHECK(route.event(k, size.first, size.second, true, req));
        CHECK(req && req->skip && !req->automatic);
        auto ticket = req->ticket;
        CHECK(p.waiting());
        CHECK(p.view()->id == "basic.introduction");
        CHECK(p.resolved(ticket));
        req.reset();
        SDL_Event d{};
        d.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
        d.button.button = SDL_BUTTON_LEFT;
        d.button.x = skip.x + 4;
        d.button.y = skip.y + 4;
        CHECK(route.event(d, size.first, size.second, true, req));
        d.type = SDL_EVENT_MOUSE_BUTTON_UP;
        d.button.x = next.x + 4;
        CHECK(route.event(d, size.first, size.second, true, req));
        CHECK(!req);
        d.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
        d.button.x = skip.x + 4;
        CHECK(route.event(d, size.first, size.second, true, req));
        d.type = SDL_EVENT_MOUSE_BUTTON_UP;
        CHECK(route.event(d, size.first, size.second, true, req));
        CHECK(req && req->skip);
        CHECK(p.resolved(req->ticket));
        req.reset();
        SDL_Event t{};
        t.type = SDL_EVENT_FINGER_DOWN;
        t.tfinger.fingerID = 3;
        t.tfinger.x = (skip.x + 5) / size.first;
        t.tfinger.y = (skip.y + 5) / size.second;
        CHECK(route.event(t, size.first, size.second, true, req));
        t.type = SDL_EVENT_FINGER_UP;
        t.tfinger.fingerID = 4;
        CHECK(route.event(t, size.first, size.second, true, req));
        CHECK(!req);
        t.tfinger.fingerID = 3;
        CHECK(route.event(t, size.first, size.second, true, req));
        CHECK(req && req->skip);
        CHECK(p.resolved(req->ticket));
        req.reset();
        k.key.key = SDLK_F6;
        CHECK(route.event(k, size.first, size.second, true, req));
        p.apply(std::nullopt);
        k.key.key = SDLK_RETURN;
        CHECK(!route.event(k, size.first, size.second, true, req));
        CHECK(!req);
        p.apply(v);
        CHECK(!route.event(k, size.first, size.second, true, req));
        CHECK(!req);
    }
    TutorialPresentation p;
    TutorialView v{
        "intro",
        "",
        "es",
        "uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis "
        "diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro",
        true,
        true};
    p.apply(v);
    TutorialRouting route(p);
    route.panel().resize(390, 844);
    WildUI ui;
    route.panel().draw(ui);
    std::optional<TutorialDismiss> req;
    SDL_Event k{};
    k.type = SDL_EVENT_KEY_DOWN;
    k.key.key = SDLK_F6;
    CHECK(route.event(k, 390, 844, true, req));
    k.key.key = SDLK_RETURN;
    CHECK(route.event(k, 390, 844, true, req));
    CHECK(!req && route.panel().page() > 0);
    route.panel().resize(740, 360);
    CHECK(route.panel().page() < route.panel().pageCount());
    auto skip = route.panel().skipButton();
    SDL_Event d{};
    d.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    d.button.button = SDL_BUTTON_LEFT;
    d.button.x = skip.x + 4;
    d.button.y = skip.y + 4;
    CHECK(route.event(d, 740, 360, true, req));
    v.canSkip = false;
    p.apply(v);
    d.type = SDL_EVENT_MOUSE_BUTTON_UP;
    CHECK(route.event(d, 740, 360, true, req));
    CHECK(!req && !p.waiting());
    k.key.key = SDLK_S;
    CHECK(!route.event(k, 740, 360, true, req));
    std::cout << "skip, routing and target geometry checks passed\n";
    return 0;
}
