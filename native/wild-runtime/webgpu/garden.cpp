#include "../lab-growth.h"
#include "../garden-draw.h"
#include "../garden-playback.h"
#include <emscripten/emscripten.h>
#include <json.hpp>

namespace {
using wild::garden::Scene;
using wild::garden::Uniform;
struct Commands {
    Scene scene;
    Uniform view[GardenFrame::capacity + 1];
    int mesh[GardenFrame::capacity];
};
static_assert(sizeof(Commands) == 6320 + 785 * 144 + 784 * 4);
struct Overlay {
    nlohmann::json rows = nlohmann::json::array();
    void sprite(const char *id, float x, float y, float w, float h, unsigned color = 0xffffffff) {
        rows.push_back({id, x, y, w, h, color});
    }
    void text(const char *label, float x, float y, float h, float w, unsigned color, bool bold = false) {
        rows.push_back({"text", x, y, w, h, color, label, bold});
    }
};
struct BrowserGarden : wild::engine::GardenPlayback {
    std::array<float, 5> heights{}, radii{};
    bool reduced = false, touch = false;
    Commands commands{};
    std::string overlay;
};
BrowserGarden view;
} // namespace

extern "C" {
EMSCRIPTEN_KEEPALIVE double wildLabGrowth(double g, double duration, double game, double morph) {
    return wild::lab::bridgeGrowth(g, duration, game, morph);
}
EMSCRIPTEN_KEEPALIVE float *wildGardenOpen(int english, int reduced, int touch) {
    view.resetGarden(english, reduced, touch, 1, 0);
    view.reduced = reduced;
    view.touch = touch;
    return view.heights.data();
}
EMSCRIPTEN_KEEPALIVE float *wildGardenRadii() { return view.radii.data(); }
EMSCRIPTEN_KEEPALIVE void wildGardenTime(int day, double seconds) {
    view.night = wild::engine::gardenNight(day, seconds);
}
// Pointer coordinates arrive normalized to the canvas on both kinds of devices.
EMSCRIPTEN_KEEPALIVE int wildGardenInput(int action, float x, float y, int finger) {
    if (view.transition > 0) return 0;
    SDL_Event e{};
    if (action == 0) e.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    else if (action >= 3) {
        e.type = SDL_EVENT_KEY_DOWN;
        e.key.key = action == 3 ? SDLK_ESCAPE : SDLK_RETURN;
    } else if (finger) {
        e.type = action == 1 ? SDL_EVENT_FINGER_DOWN : SDL_EVENT_FINGER_UP;
        e.tfinger.x = x;
        e.tfinger.y = y;
    } else {
        e.type = action == 1 ? SDL_EVENT_MOUSE_BUTTON_DOWN : SDL_EVENT_MOUSE_BUTTON_UP;
        e.button.button = SDL_BUTTON_LEFT;
        e.button.x = x * view.space.width;
        e.button.y = y * view.space.height;
    }
    const bool planted = view.interact(e);
    return view.garden.cancelled ? -1 : int(planted);
}
EMSCRIPTEN_KEEPALIVE const Commands *wildGardenFrame(int w, int h, float dt, float completed) {
    view.ready = completed >= 1.f;
    const auto frame = view.advance(w, h, dt, view.reduced, 0, view.touch, completed);
    view.presented = true;
    auto &c = view.commands;
    c.scene = wild::garden::lighting(frame, w, h);
    c.view[0] = wild::garden::view(frame, c.scene, w, h);
    for (size_t i = 0; i < frame.plants.size(); ++i) {
        c.view[i + 1] = c.view[0];
        c.mesh[i] = pose(c.view[i + 1], frame.plants[i], view.heights, view.radii);
    }
    return &c;
}
EMSCRIPTEN_KEEPALIVE const char *wildGardenOverlay() {
    Overlay overlay;
    if (view.transition < .35f) view.garden.draw(overlay, view.night);
    view.overlay = nlohmann::json::array({view.space.width, view.space.height, overlay.rows}).dump();
    return view.overlay.c_str();
}
}
