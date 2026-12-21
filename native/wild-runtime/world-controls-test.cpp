#define WILD_HUD_TEST 1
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
    // Live controls are exercised against the same class and geometry as draw.
    auto press = [&](int id) {
        auto controls = c.testControls();
        for (const auto &r : controls)
            if (int(r[0]) == id) {
                SDL_Event event{};
                event.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
                event.button.button = SDL_BUTTON_LEFT;
                event.button.x = r[1] + r[3] / 2;
                event.button.y = r[2] + r[4] / 2;
                c.event(event);
                event.type = SDL_EVENT_MOUSE_BUTTON_UP;
                c.event(event);
                return;
            }
        check(false, "control exists");
    };
    int viewportW = 1280, viewportH = 720;
    auto touchPress = [&](int id) {
        auto controls = c.testControls();
        for (const auto &r : controls)
            if (int(r[0]) == id) {
                SDL_Event event{};
                event.type = SDL_EVENT_FINGER_DOWN;
                event.tfinger.fingerID = 97;
                event.tfinger.x = (r[1] + r[3] / 2) / viewportW;
                event.tfinger.y = (r[2] + r[4] / 2) / viewportH;
                c.event(event);
                event.type = SDL_EVENT_FINGER_UP;
                c.event(event);
                return;
            }
        check(false, "touch control exists");
    };
    auto geometry = [&](const char *label) {
        auto controls = c.testControls();
        for (size_t i = 0; i < controls.size(); ++i) {
            auto a = controls[i];
            check(a[1] >= 0 && a[2] >= 0 && a[1] + a[3] <= viewportW && a[2] + a[4] <= viewportH &&
                      a[3] >= 44 && a[4] >= 44,
                  label);
            for (size_t j = 0; j < i; ++j) {
                auto b = controls[j];
                bool overlap =
                    a[1] < b[1] + b[3] && b[1] < a[1] + a[3] && a[2] < b[2] + b[4] && b[2] < a[2] + a[4];
                check(!overlap, label);
            }
        }
    };
    auto renderBounds = [&]() {
#ifndef WORLD_UI_TEST_CAPTURE
        ui.begin();
        c.draw(ui);
        check(!ui.vertices.empty(), "modal produces real vertices");
        for (const auto &v : ui.vertices)
            check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.y >= -1 &&
                      v.x <= viewportW + 1 && v.y <= viewportH + 1,
                  "modal stays in viewport");
#endif
    };
    c.resize(1280, 720);
    c.open(f, g, p);
    c.live.available = true;
    press(90);
    check(c.action == "play", "play action");
    c.action.clear();
    c.live.active = true;
    c.live.extra = true;
    check(!c.bloqueaReloj(), "clock runs during exploration");
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("live geometry");
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    key(c, SDLK_P);
    check(c.action == "pause", "pause action");
    c.action.clear();
    press(12);
    check(c.action == "speed", "speed action");
    c.action.clear();
    key(c, SDLK_B);
    geometry("center placement geometry");
    key(c, SDLK_N);
    check(c.action == "recommended", "recommended action");
    c.action.clear();
    key(c, SDLK_B);
    SDL_Event ground{};
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ground.button.button = SDL_BUTTON_LEFT;
    ground.button.x = 640;
    ground.button.y = 360;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action == "center" && std::isfinite(c.pointX) && std::isfinite(c.pointZ), "center ground pick");
    c.action.clear();
    key(c, SDLK_C);
    check(c.bloqueaReloj(), "crop chooser blocks clock");
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("crop chooser geometry");
        renderBounds();
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    press(43);
    check(c.crop == 3 && !c.bloqueaReloj(), "crop index and clock resumes");
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    c.event(ground);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    c.event(ground);
    check(c.action == "plant", "plant ground pick");
    c.action.clear();
    key(c, SDLK_H);
    check(c.bloqueaReloj(), "additional hiring blocks clock");
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("additional hiring geometry");
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    press(70);
    check(c.crew[0] == 1, "extra count");
    check(c.testHireCost() == 40, "full day young wage");
    g.time = 100;
    check(c.testHireCost() == 24, "prorated young wage");
    press(71);
    press(72);
    press(73);
    check(c.testHireCost() == 89, "combined cost rounded once");
    c.live.youngWage = 50;
    c.live.olderWage = 35;
    check(c.testHireCost() == 108, "cost uses engine wages");
    c.live.youngWage = 40;
    c.live.olderWage = 30;
    for (int i = 0; i < 25; i++)
        press(70);
    check(c.testHireCost() > g.money, "over budget fixture");
    press(80);
    check(c.action == "extra", "engine receives over-budget request");
    c.action.clear();
    c.live.busy = true;
    press(80);
    check(c.action.empty(), "busy prevents duplicate request");
    c.live.busy = false;
    c.live.message = "Saldo insuficiente";
    int prior = c.crew[0];
    press(60);
    check(c.crew[0] == prior - 1 && c.live.message == "Saldo insuficiente",
          "rejection retains editable selection");
    press(80);
    check(c.action == "extra", "retry sends corrected selection");
    c.action.clear();
    c.live.message.clear();
    c.extraAccepted();
    check(c.crew[0] == 0 && !c.bloqueaReloj(), "success closes and clears extra selection");
    g.time = 0;
    c.live.hiring = true;
    c.update(.01f);
    check(c.bloqueaReloj(), "mandatory hiring blocks clock");
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        viewportW = size.first;
        viewportH = size.second;
        c.resize(viewportW, viewportH);
        geometry("mandatory hiring geometry");
        renderBounds();
    }
    viewportW = 1280;
    viewportH = 720;
    c.resize(viewportW, viewportH);
    g.money = 0;
    press(72);
    check(c.crew[2] == 1, "hiring count");
    press(80);
    check(c.action == "hire", "hire action even with zero balance");
    c.action.clear();
    c.live.message = "Saldo insuficiente";
    c.back = false;
    key(c, SDLK_ESCAPE);
    check(!c.back && c.bloqueaReloj(), "mandatory hiring escape confirms exit");
    geometry("hiring return confirmation geometry");
    key(c, SDLK_RETURN);
    check(!c.back && c.crew[2] == 1 && c.bloqueaReloj(), "cancel return retains rejected selection");
    touchPress(84);
    check(!c.back, "mandatory hiring touch back requires confirmation");
    touchPress(83);
    check(c.back, "mandatory hiring touch confirms return");
    c.back = false;
    g.money = 626;
    c.live.message.clear();
    c.live.hiring = false;
    c.update(.01f);
    press(10);
    check(c.bloqueaReloj(), "menu blocks clock");
    geometry("menu geometry");
    press(18);
    check(c.action == "save" && !c.bloqueaReloj(), "save action and clock resumes");
    c.action.clear();
    c.live.busy = true;
    key(c, SDLK_P);
    check(c.action.empty(), "busy suppresses commands");
    c.live.busy = false;
    key(c, SDLK_B);
    ground.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    ground.button.x = 640;
    ground.button.y = 360;
    c.event(ground);
    SDL_Event drag{};
    drag.type = SDL_EVENT_MOUSE_MOTION;
    drag.motion.x = 680;
    drag.motion.y = 360;
    c.event(drag);
    ground.type = SDL_EVENT_MOUSE_BUTTON_UP;
    ground.button.x = 680;
    c.event(ground);
    check(c.action.empty(), "drag never places");
    key(c, SDLK_ESCAPE);
    key(c, SDLK_B);
    SDL_Event touch{};
    touch.type = SDL_EVENT_FINGER_DOWN;
    touch.tfinger.fingerID = 1;
    touch.tfinger.x = .4f;
    touch.tfinger.y = .5f;
    c.event(touch);
    touch.tfinger.fingerID = 2;
    touch.tfinger.x = .6f;
    c.event(touch);
    touch.type = SDL_EVENT_FINGER_UP;
    c.event(touch);
    touch.tfinger.fingerID = 1;
    c.event(touch);
    check(c.action.empty(), "pinch never places");
    key(c, SDLK_ESCAPE);
    c.back = false;
    key(c, SDLK_ESCAPE);
    check(!c.back, "return asks confirmation");
    geometry("return confirmation geometry");
    key(c, SDLK_RETURN);
    check(!c.back, "default confirmation cancels");
    key(c, SDLK_ESCAPE);
    press(83);
    check(c.back, "explicit confirmation returns");
    c.back = false;
#ifndef WORLD_UI_TEST_CAPTURE
    for (const char *id :
         {"hud-clock", "hud-money", "hud-days", "hud-menu", "hud-home-landscape", "hud-build-landscape",
          "hud-grow-landscape", "hud-home-portrait", "hud-build-portrait", "hud-grow-portrait"})
        check(ui.entries.count(id) == 1, "HUD atlas sprite exists");
    for (int i = 0; i < 4; i++)
        check(ui.entries.count("hud-portrait" + std::to_string(i)) == 1, "hiring portrait exists");
    for (int i = 0; i < 8; i++)
        check(ui.entries.count("hud-crop" + std::to_string(i)) == 1, "crop sprite exists");
    ui.begin();
    c.draw(ui);
    check(ui.vertices.size() > 180, "live HUD draws with real WildUI");
#endif
    check(g.day == 73 && g.money == 626 && g.time == 0, "live HUD does not mutate campaign");
    WorldFrame village = f;
    village.items.push_back({});
    g.biome = 0;
    WorldControls focused;
    focused.resize(1280, 720);
    focused.open(village, g, p);
    check(focused.camera.distance == 25 && std::abs(focused.camera.pitch - .72f) < 1e-6,
          "savanna village framing");
    focused.focusCenter(14, 3);
    check(focused.camera.x == 10 && focused.camera.z == -5, "focus transition starts at existing camera");
    for (int i = 0; i < 8; i++)
        focused.update(.1f);
    check(std::abs(focused.camera.x - 14) < 1e-5 && std::abs(focused.camera.z - 3) < 1e-5,
          "focus transition reaches center");
    focused.recenter();
    check(focused.camera.x == 14 && focused.camera.z == 3, "recenter uses new home");
    focused.focusCenter(16, 6);
    key(focused, SDLK_LEFT);
    focused.update(.1f);
    key(focused, SDLK_LEFT, false);
    float heldX = focused.camera.x, heldZ = focused.camera.z;
    for (int i = 0; i < 8; i++)
        focused.update(.1f);
    check(focused.camera.x == heldX && focused.camera.z == heldZ, "pan interrupts automatic focus");
    Preferences reduced = p;
    reduced.reduced = true;
    focused.open(village, g, reduced);
    focused.focusCenter(14, 3);
    check(focused.camera.x == 14 && focused.camera.z == 3, "reduced motion focuses immediately");
    g.biome = 4;
    std::printf("world controls: %d failures\n", failures);
    return failures ? 1 : 0;
}
