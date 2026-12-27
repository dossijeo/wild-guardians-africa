#pragma once
#include "wild-ui.h"
#include <SDL3/SDL.h>
#include <cmath>

namespace wild::engine {
// Retain native 3D resolution. Both the atlas and pointer coordinates use
// this logical canvas. SDL finger events already use normalized coordinates.
struct UiSpace {
    float scale = 1;
    int width = 0, height = 0;

    void resize(int w, int h, bool touch) {
        scale = touch ? std::max(1.f, std::min(h / 376.f, w / 568.f)) : 1.f;
        width = int(std::round(w / scale));
        height = int(std::round(h / scale));
    }
    template<class Rect> Rect physical(Rect rect) const {
        rect.x *= scale;
        rect.y *= scale;
        rect.w *= scale;
        rect.h *= scale;
        return rect;
    }
    SDL_Event input(SDL_Event e) const {
        if (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN || e.type == SDL_EVENT_MOUSE_BUTTON_UP) {
            e.button.x /= scale;
            e.button.y /= scale;
        } else if (e.type == SDL_EVENT_MOUSE_MOTION) {
            e.motion.x /= scale;
            e.motion.y /= scale;
            e.motion.xrel /= scale;
            e.motion.yrel /= scale;
        }
        return e;
    }
    void apply(WildUI &ui, size_t start = 0) const {
        if (scale == 1) return;
        for (size_t i = start; i < ui.vertices.size(); ++i) {
            auto &vertex = ui.vertices[i];
            vertex.x *= scale;
            vertex.y *= scale;
        }
    }
};
} // namespace wild::engine
