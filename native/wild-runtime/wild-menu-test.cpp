#include "wild-menu.h"
#include <cstdio>
static int failures = 0;
static void check(bool value, const char* message) {
    if (!value) {
        std::fprintf(stderr, "FAIL: %s\n", message);
        ++failures;
    }
}
static void key(WildMenu& m, SDL_Keycode value, SDL_Keymod mod = SDL_KMOD_NONE) {
    SDL_Event e{};
    e.type = SDL_EVENT_KEY_DOWN;
    e.key.key = value;
    e.key.mod = mod;
    m.event(e);
}
static void mouse(WildMenu& m, SDL_EventType type, float x, float y) {
    SDL_Event e{};
    e.type = type;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = x;
    e.button.y = y;
    m.event(e);
}
static void finger(WildMenu& m, SDL_EventType type, float x, float y) {
    SDL_Event e{};
    e.type = type;
    e.tfinger.touchID = 7;
    e.tfinger.fingerID = 3;
    e.tfinger.x = x;
    e.tfinger.y = y;
    m.event(e);
}
int main() {
    WildMenu m;
    m.resize(1280, 800);
    check(m.focus == "new", "initial focus");
    key(m, SDLK_DOWN);
    check(m.focus == "options", "down to options");
    key(m, SDLK_RETURN);
    check(m.screen == "options", "enter options");
    const float old = m.sun;
    key(m, SDLK_RIGHT);
    check(m.sun > old, "right changes sun");
    const float increased = m.sun;
    mouse(m, SDL_EVENT_MOUSE_BUTTON_DOWN, 466, 306);
    mouse(m, SDL_EVENT_MOUSE_BUTTON_UP, 466, 306);
    check(m.sun < increased, "pointer minus reduces sun");
    mouse(m, SDL_EVENT_MOUSE_BUTTON_DOWN, 814, 306);
    mouse(m, SDL_EVENT_MOUSE_BUTTON_UP, 814, 306);
    check(m.sun > old, "pointer plus increases sun");
    key(m, SDLK_ESCAPE);
    check(m.screen == "home" && m.focus == "options", "escape to home");
    key(m, SDLK_ESCAPE);
    check(m.screen == "exit" && !m.quit, "escape asks before exit");
    key(m, SDLK_ESCAPE);
    check(m.screen == "home" && !m.quit, "exit cancel");
    mouse(m, SDL_EVENT_MOUSE_BUTTON_DOWN, 1246, 34);
    mouse(m, SDL_EVENT_MOUSE_BUTTON_UP, 100, 700);
    check(m.screen == "home", "drag outside does not activate");
    finger(m, SDL_EVENT_FINGER_DOWN, 1246.f / 1280.f, 34.f / 800.f);
    finger(m, SDL_EVENT_FINGER_UP, 1246.f / 1280.f, 34.f / 800.f);
    check(m.screen == "help", "normalized finger opens help");
    key(m, SDLK_ESCAPE);
    check(m.screen == "home", "return from help");
    key(m, SDLK_ESCAPE);
    key(m, SDLK_TAB);
    key(m, SDLK_RETURN);
    check(m.quit, "exit confirmed");
    WildMenu n;
    n.resize(390, 844);
    finger(n, SDL_EVENT_FINGER_DOWN, 356.f / 390.f, 34.f / 844.f);
    SDL_Event lost{};
    lost.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    n.event(lost);
    finger(n, SDL_EVENT_FINGER_UP, 356.f / 390.f, 34.f / 844.f);
    check(n.screen == "home", "focus loss cancels touch");
    finger(n, SDL_EVENT_FINGER_DOWN, 356.f / 390.f, 34.f / 844.f);
    finger(n, SDL_EVENT_FINGER_UP, 356.f / 390.f, 34.f / 844.f);
    check(n.screen == "help", "portrait touch help");
    key(n, SDLK_ESCAPE);
    key(n, SDLK_RETURN);
    check(n.screen == "help", "return activates focused help");
    key(n, SDLK_ESCAPE);
    n.focus = "new";
    key(n, SDLK_RETURN);
    check(n.screen == "biome", "new opens biome");
    finger(n, SDL_EVENT_FINGER_DOWN, 285.f / 390.f, 282.f / 844.f);
    finger(n, SDL_EVENT_FINGER_UP, 285.f / 390.f, 282.f / 844.f);
    check(n.screen == "biome" && n.focus == "biome1", "tap selects without advancing");
    key(n, SDLK_LEFT);
    check(n.focus == "biome0", "left selects biome");
    key(n, SDLK_RIGHT);
    check(n.focus == "biome1", "arrow changes biome focus");
    key(n, SDLK_RETURN);
    check(n.screen == "culture", "enter advances from biome");
    key(n, SDLK_RETURN);
    check(n.screen == "summary", "enter advances from culture to honest summary");
    key(n, SDLK_ESCAPE);
    check(n.screen == "culture", "summary returns to culture");
    WildMenu gallery;
    gallery.resize(740, 360);
    gallery.focus = "library";
    key(gallery, SDLK_RETURN);
    key(gallery, SDLK_RETURN);
    key(gallery, SDLK_RIGHT);
    check(gallery.focus == "biome1", "gallery biome arrow");
    key(gallery, SDLK_ESCAPE);
    key(gallery, SDLK_DOWN);
    key(gallery, SDLK_RETURN);
    check(gallery.screen == "library-culture", "gallery culture screen");
    key(gallery, SDLK_RIGHT);
    check(gallery.focus == "culture1", "gallery culture arrow");
    key(gallery, SDLK_ESCAPE);
    key(gallery, SDLK_ESCAPE);
    gallery.focus = "new";
    key(gallery, SDLK_RETURN);
    check(gallery.focus == "biome0", "gallery leaves selected biome intact");
    key(gallery, SDLK_RETURN);
    check(gallery.focus == "culture0", "gallery leaves selected culture intact");
    if (failures) {
        std::fprintf(stderr, "%d failures\n", failures);
        return 1;
    }
    std::puts("wild-menu input checks passed");
    return 0;
}
