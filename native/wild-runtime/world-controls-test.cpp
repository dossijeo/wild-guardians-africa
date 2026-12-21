#include "world-controls.h"
#include <cmath>
#include <cstdio>
float WorldFrame::heightAt(float x, float z) const {
    return 2.f + .1f * x + .05f * z + ((x > 13 && x < 18) ? 20.f : 0.f);
}
static int failures = 0;
static void check(bool b, const char *s) {
    if (!b) {
        std::printf("FAIL %s\n", s);
        ++failures;
    }
}
static void key(WorldControls &c, SDL_Keycode k, bool down = true) {
    SDL_Event e{};
    e.type = down ? SDL_EVENT_KEY_DOWN : SDL_EVENT_KEY_UP;
    e.key.key = k;
    c.event(e);
}
int main() {
    WorldFrame f;
    f.x = 10;
    f.z = -5;
    Campaign g;
    g.day = 73;
    g.time = 0;
    g.money = 626;
    g.biome = 4;
    Preferences p;
    WorldControls c;
    c.resize(1280, 720);
    c.open(f, g, p);
    check(c.camera.x == 10 && c.camera.z == -5, "initial focus");
    check(c.camera.y >= f.heightAt(10, -5) + .18f, "terrain focus");
    for (int i = 1; i <= 32; ++i) {
        float t = i / 32.f, h = c.camera.distance * std::cos(c.camera.pitch) * t,
              x = c.camera.x + std::sin(c.camera.yaw) * h, z = c.camera.z + std::cos(c.camera.yaw) * h,
              y = c.camera.y + c.camera.distance * std::sin(c.camera.pitch) * t;
        check(y >= f.heightAt(x, z) + .17f, "terrain sampled clearance");
    }
    for (auto k : {SDLK_LEFT, SDLK_RIGHT, SDLK_UP, SDLK_DOWN}) {
        c.recenter();
        float x = c.camera.x, z = c.camera.z, yaw = c.camera.yaw;
        key(c, k);
        c.update(.1f);
        key(c, k, false);
        float dx = c.camera.x - x, dz = c.camera.z - z;
        float right = dx * std::cos(yaw) - dz * std::sin(yaw), up = -dx * std::sin(yaw) - dz * std::cos(yaw);
        check(k == SDLK_LEFT    ? right < 0
              : k == SDLK_RIGHT ? right > 0
              : k == SDLK_UP    ? up > 0
                                : up < 0,
              "arrow moves in visible direction");
    }
    c.recenter();
    key(c, SDLK_RIGHT);
    for (int i = 0; i < 100; ++i)
        c.update(.1f);
    key(c, SDLK_RIGHT, false);
    check(c.camera.x >= -38 && c.camera.x <= 58 && c.camera.z >= -53 && c.camera.z <= 43, "pan bounded");
    SDL_Event e{};
    e.type = SDL_EVENT_MOUSE_WHEEL;
    e.wheel.y = 100;
    c.event(e);
    c.update(.01f);
    check(c.camera.distance >= 4, "zoom lower bound");
    e.wheel.y = -100;
    c.event(e);
    c.update(.01f);
    check(c.camera.distance <= 65, "zoom upper bound");
    key(c, SDLK_R);
    check(c.camera.x == 10 && c.camera.z == -5 && c.camera.distance == 38, "recenter");
    float old = c.camera.yaw;
    e = {};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_RIGHT;
    e.button.x = 400;
    e.button.y = 300;
    c.event(e);
    e.type = SDL_EVENT_MOUSE_MOTION;
    e.motion.x = 440;
    e.motion.y = 330;
    c.event(e);
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    e.button.button = SDL_BUTTON_RIGHT;
    c.event(e);
    c.update(.01f);
    check(c.camera.yaw != old, "right drag rotates");
    c.resize(390, 844);
    e = {};
    e.type = SDL_EVENT_FINGER_DOWN;
    e.tfinger.fingerID = 3;
    e.tfinger.x = .2f;
    e.tfinger.y = .5f;
    c.event(e);
    e.tfinger.fingerID = 4;
    e.tfinger.x = .8f;
    c.event(e);
    float d = c.camera.distance;
    e.type = SDL_EVENT_FINGER_MOTION;
    e.tfinger.fingerID = 4;
    e.tfinger.x = .95f;
    c.event(e);
    check(c.camera.distance < d, "pinch zoom");
    c.cancelPointer();
    c.info = false;
    e = {};
    e.type = SDL_EVENT_FINGER_DOWN;
    e.tfinger.fingerID = 7;
    e.tfinger.x = .5f;
    e.tfinger.y = .97f;
    c.event(e);
    e.type = SDL_EVENT_FINGER_UP;
    e.tfinger.fingerID = 8;
    c.event(e);
    check(!c.info, "other finger cannot activate");
    e.tfinger.fingerID = 7;
    c.event(e);
    check(c.info, "touch info");
    c.cancelPointer();
    c.info = false;
    e = {};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 195;
    e.button.y = 820;
    c.event(e);
    key(c, SDLK_RETURN);
    check(!c.info, "keyboard cannot activate during pointer press");
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 195;
    e.button.y = 820;
    c.event(e);
    check(c.info, "pointer activates once");
    c.back = false;
    key(c, SDLK_ESCAPE);
    check(c.back, "escape back");
    c.back = false;
    e = {};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 300;
    e.button.y = 820;
    c.event(e);
    e.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    c.event(e);
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 300;
    e.button.y = 820;
    c.event(e);
    check(!c.back, "focus loss cancels");
    WildUI ui;
#ifndef WORLD_UI_TEST_CAPTURE
    check(ui.load(), "real WildUI atlas loads");
#endif
    c.draw(ui);
#ifdef WORLD_UI_TEST_CAPTURE
    check(ui.last.find("Gran cañón") != std::string::npos && ui.last.find("07:05") != std::string::npos,
          "ES biome and clock");
    p.english = true;
    c.open(f, g, p);
    ui.last.clear();
    c.draw(ui);
    check(ui.last.find("Grand Canyon") != std::string::npos, "EN biome");
#else
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        c.resize(size.first, size.second);
        ui.begin();
        c.draw(ui);
        check(ui.vertices.size() > 180, "real HUD creates glyphs and panels");
        for (const auto &v : ui.vertices)
            check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.x <= size.first + 1 &&
                      v.y >= -1 && v.y <= size.second + 1,
                  "HUD stays in viewport");
    }
    c.resize(390, 844);
    ui.begin();
    c.draw(ui);
    check(ui.vertices.size() > 180, "real HUD creates glyphs and panels");
    for (const auto &v : ui.vertices)
        check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.x <= 391 && v.y >= -1 && v.y <= 845,
              "portrait HUD stays in viewport");
    auto es = ui.vertices;
    ui.begin();
    p.english = true;
    c.open(f, g, p);
    c.draw(ui);
    bool differs = es.size() != ui.vertices.size();
    for (size_t i = 0; !differs && i < es.size(); ++i)
        differs = es[i].u != ui.vertices[i].u || es[i].v != ui.vertices[i].v;
    check(differs, "real ES and EN text differ");
    ui.begin();
    ui.text("Exploración · Gran cañón", 200, 200, 20, 350);
    check(ui.vertices.size() >= 120, "accented text creates real glyph vertices");
#endif
    check(g.day == 73 && g.money == 626 && g.time == 0, "read-only campaign");
    std::printf("world controls: %d failures\n", failures);
    return failures ? 1 : 0;
}
