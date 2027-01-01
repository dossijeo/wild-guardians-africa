#include "garden-playback.h"
#include "growth-sample.h"
#include <cmath>
#include <cstdio>
#include <string>
static int failures = 0;
static void check(bool yes, const char *label) {
    if (!yes) {
        std::printf("FAIL %s\n", label);
        ++failures;
    }
}
static bool key(LoadingGarden &g, SDL_Keycode k) {
    SDL_Event e{};
    e.type = SDL_EVENT_KEY_DOWN;
    e.key.key = k;
    return g.event(e);
}
static bool click(LoadingGarden &g, float x, float y) {
    SDL_Event e{};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = x;
    e.button.y = y;
    g.event(e);
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    return g.event(e);
}
// Measure real glyph quads in the shipped atlas. Text on the board uses its
// full centerline, leaving an independent right-hand column for the number.
static void lettering(WildUI &ui, int width, int height, bool english, float progress) {
    LoadingGarden garden;
    garden.reset(english, false);
    garden.resize(width, height);
    garden.update(.4f, progress, false);
    ui.begin();
    garden.draw(ui, 0);
    struct Bounds {
        float left = 1e6f, top = 1e6f, right = -1e6f, bottom = -1e6f;
        void add(const UiVertex &v) {
            left = std::min(left, v.x);
            right = std::max(right, v.x);
            top = std::min(top, v.y);
            bottom = std::max(bottom, v.y);
        }
        bool centered(float x, float y) const {
            return left < right && top < bottom && std::abs((left + right) * .5f - x) < 2 &&
                   std::abs((top + bottom) * .5f - y) < 2;
        }
    } board, title, percent, hint, cancel, go;
    const auto &sprite = ui.entries.at("loading-garden");
    for (const auto &v : ui.vertices) {
        if (v.u0 == float(sprite.x) / ui.width && v.v0 == float(sprite.y) / ui.height)
            board.add(v);
        switch (int(std::round(v.g * 255))) {
        case 244:
            (v.y > height / 2 ? title : v.x < width / 2 ? cancel : go).add(v);
            break;
        case 219:
            percent.add(v);
            break;
        case 32:
            hint.add(v);
            break;
        }
    }
    const float h = board.bottom - board.top, w = board.right - board.left;
    const bool small = height < 480 || height >= width;
    const float center = small ? 75.f : 87.f, row = small ? 35.f : 39.f;
    check(title.centered(width * .5f, board.top + h * .535f), "centered loading title");
    check(percent.centered(board.left + w * .818f, board.top + h * .535f) && percent.left > title.right + 3,
          "progress column");
    check(hint.centered(width * .5f, board.top + h * .845f) && hint.right - hint.left < w * .57f,
          "centered prompt");
    check(cancel.centered(center, row), "centered cancel");
    if (progress >= .99f)
        check(go.centered(width - center, row), "centered continue");
}
static void playback(bool desktop, bool reduced) {
    wild::engine::GardenPlayback p;
    p.resetGarden(true, reduced, !desktop, 2, 350);
    auto step = [&](bool loaded) {
        p.ready = loaded;
        return desktop ? p.desktop(1280, 720, .05f, reduced, 3, true, loaded)
                       : p.advance(1280, 720, .05f, reduced, 3, true, .43f);
    };
    const auto opening = step(false);
    check(opening.biome == 3 && opening.night > .999f && opening.plants.size() == 4, "shared garden opening");
    p.presented = true;
    for (int i = 0; i < 180; ++i) step(false);
    if (!desktop) check(std::abs(p.garden.fraction() - .43) < .001, "waiting alone cannot advance load progress");
    check(!p.finishing && !p.transition, "no reveal before world is ready");
    SDL_Event e{};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = desktop ? 640 : p.space.width * .5f;
    e.button.y = desktop ? 360 : p.space.height * .5f;
    p.interact(e);
    step(true);
    check(!p.finishing, "hold while a seed is being placed");
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    check(p.interact(e) && step(true).plants.size() == 5 && !p.finishing, "wait for the new plant");
    for (int i = 0; i < 150; ++i) step(true);
    check(p.transition == 1, "garden yields to world");
    p.resetGarden(false, reduced, !desktop, 1, 0);
    check(!p.transition && !p.presented && !p.night && step(false).plants.size() == 4, "clean second opening");
}
int main() {
    for (bool reduced : {false, true}) {
        playback(false, reduced);
        playback(true, reduced);
    }
    const std::array<float, 5> heights = {.30f, .65f, 1.3f, 1.7f, 2.1f}, radii = {.1f, .2f, .4f, .45f, .5f};
    const float marks[] = {.065f, .27f, .53f, .78f, 1.f};
    for (int stage = 0; stage < 4; ++stage) {
        const auto start = sampleMaize(marks[stage], heights, radii);
        const auto mid = sampleMaize(marks[stage] + .81f * (marks[stage + 1] - marks[stage]), heights, radii);
        const auto end = sampleMaize(marks[stage + 1], heights, radii);
        check(start.stage == stage && start.bridge == -1, "outgoing maize mesh");
        check(mid.bridge == stage && std::abs(mid.t - .5f) < .001f, "maize morph midpoint");
        check(end.stage == stage + 1 && end.bridge == -1, "incoming maize mesh");
    }
    LoadingGarden g;
    g.reset(false, false);
    g.resize(1280, 720);
    auto f = g.frame();
    {
        auto plot = g;
        check(click(plot, 640, 364), "plant exactly at tap");
        check(!click(plot, 640, 364), "occupied tap never relocates");
        check(click(plot, 66, 430), "plant outside the pool of light");
        check(!click(plot, 640, 190), "no seed in the sky");
        const auto seed = plot.frame().plants.back();
        check(std::hypot(seed.x,seed.z)>4.3, "use the outer soil");
        // Project the root back through the initial camera, independent of input math.
        const double q = .6*seed.x + .8*seed.z - 8, h = std::hypot(8.,1.95);
        const double depth = (-8*q+3.01*1.95)/h, k = 360/std::tan(20*3.141592653589793/180);
        check(std::abs(640+k*(.8*seed.x-.6*seed.z)/depth-66)<.02 &&
              std::abs(360-k*(-3.01*8-1.95*q)/h/depth-430)<.02, "soil contact under pointer");
        check(plot.frame().plants.size()==6, "only valid taps add plants");
    }
    {
        auto plot = g;
        plot.update(.4f, .81f, false);
        for (int y = 300; y <= 490; y += 38)
            for (int x = 70; x <= 1210; x += 95) click(plot, x, y);
        const auto count = plot.frame().plants.size();
        check(count > 24, "free soil remains plantable after the eighteenth plant");
        check(!click(plot, 70, 300) && plot.frame().plants.size() == count, "dense garden rejects duplicate");
    }
    check(f.plants.size() == 4, "four initial plants");
    check(std::abs(f.plants[0].x + .96f) < .001f, "original positions");
    g.update(.35f, .7f, false);
    check(g.frame().plants[0].growth > .69f, "initial growth follows progress");
    check(!key(g, SDLK_RETURN) && !g.proceed, "enter below threshold ignored");
    float first = g.frame().angle;
    g.update(.1f, .2f, false);
    check(g.frame().angle > first, "orbit advances");
    check(g.frame().plants[0].growth > .69f, "progress monotonic");
    check(click(g, 640, 390), "plant by real camera ray");
    check(g.frame().plants.size() == 5, "planted once");
    SDL_Event e{};
    e.type = SDL_EVENT_MOUSE_BUTTON_DOWN;
    e.button.button = SDL_BUTTON_LEFT;
    e.button.x = 640;
    e.button.y = 380;
    g.event(e);
    e.type = SDL_EVENT_MOUSE_BUTTON_UP;
    e.button.x = 700;
    check(!g.event(e) && g.frame().plants.size() == 5, "drag does not plant");
    g.update(1.f, .99f, false);
    key(g, SDLK_SPACE);
    check(g.proceed, "space at 99 percent");
    g.proceed = false;
    click(g, 1200, 35);
    check(g.proceed, "continue button");
    check(click(g, 700, 400), "late crop planted");
    g.update(.1f, 1.f, true);
    check(!click(g, 640, 390), "ready blocks planting");
    check(!g.mature(), "new crop catches up");
    for (int i = 0; i < 10; ++i)
        g.update(.1f, 1.f, true);
    check(g.mature(), "ready matures");
    float stop = g.frame().angle;
    for (int i = 0; i < 10; ++i)
        g.update(.1f, 1, true);
    check(std::abs(g.frame().angle - stop) < .002f, "orbit stops after ready");
    g.reset(true, true);
    g.resize(390, 844);
    g.update(.5f, .5f, false);
    check(g.frame().angle == 0, "reduced motion");
    e = {};
    e.type = SDL_EVENT_FINGER_DOWN;
    e.tfinger.x = .5f;
    e.tfinger.y = .53f;
    g.event(e);
    check(g.interacting(), "touch held");
    e.type = SDL_EVENT_FINGER_UP;
    e.tfinger.fingerID = 99;
    check(!g.event(e) && g.interacting(), "other finger ignored");
    e.tfinger.fingerID = 0;
    bool planted = g.event(e);
    check(planted && !g.interacting(), "normalized touch plants");
    e.type = SDL_EVENT_FINGER_DOWN;
    e.tfinger.x = .1f;
    e.tfinger.y = .03f;
    g.event(e);
    e.type = SDL_EVENT_FINGER_UP;
    g.event(e);
    check(g.cancelled, "touch cancel");
    g.reset(false, false);
    e = {};
    e.type = SDL_EVENT_FINGER_DOWN;
    e.tfinger.fingerID = 3;
    e.tfinger.x = .5f;
    e.tfinger.y = .5f;
    g.event(e);
    e.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    g.event(e);
    check(!g.interacting(), "focus loss cancels gesture");
    e.type = SDL_EVENT_FINGER_UP;
    e.tfinger.fingerID = 3;
    check(!g.event(e), "release after focus loss ignored");
    key(g, SDLK_ESCAPE);
    check(g.cancelled, "escape cancels");
    WildUI ui;
    if (!ui.load()) {
        std::fprintf(stderr, "UI atlas: %s\n", SDL_GetError());
        return 1;
    }
    for (bool english : {false, true})
        for (float progress : {0.f, .54f, .99f}) {
            lettering(ui, 1280, 720, english, progress);
            lettering(ui, 740, 360, english, progress);
            lettering(ui, 390, 844, english, progress);
        }
    std::printf("loading garden: %d failures\n", failures);
    return failures ? 1 : 0;
}
