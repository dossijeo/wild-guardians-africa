#pragma once
#include "hud-header.h"
#include <initializer_list>
namespace wild {
struct PlayerRect {
    float x, y, w, h;
};
inline PlayerRect playerRect(int w, int h, int id) {
    const auto layout = hudHeaderLayout(w, h);
    const float scale = std::max(.56f, layout.scale);
    const float left = w - layout.margin() - 170*scale;
    const float height = std::max(44.f, 60*scale);
    const float top = h - layout.margin() - height;
    const float pause = std::max(44.f, 68*scale);
    if (id == 11) return {left, top, pause, height};
    if (id == 12) return {left + pause, top, 170*scale - pause, height};
    return {};
}
inline int playerHit(int w, int h, float x, float y) {
    for (int id : {11, 12}) {
        auto r = playerRect(w, h, id);
        if (x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)
            return id;
    }
    return 0;
}
template <class UI> void drawPlayerPart(UI &ui, int w, int h, int id, bool paused, int speed) {
    const auto r = playerRect(w, h, 11);
    const auto next = playerRect(w, h, 12);
    const float s = (r.w+next.w)/170, y = r.y + r.h / 2;
    if (id == 11) {
        ui.sprite("player", r.x, y - 30*s, 170*s, 65*s);
        ui.sprite(paused ? "play-icon" : "pause-icon", r.x + 5*s, y - 26*s, 52*s, 52*s);
    } else if (id == 12) {
        ui.sprite("forward-icon", r.x + 83*s, y - 13*s, 30*s, 26*s);
        ui.text(std::to_string(speed) + "x", r.x + 134*s, y, 23*s, 38*s, 0xffe6b5ff);
    }
}
} // namespace wild
