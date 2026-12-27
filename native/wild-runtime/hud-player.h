#pragma once
#include <string>
#include <initializer_list>
namespace wild {
struct PlayerRect {
    float x, y, w, h;
};
inline float playerLeft(int w) { return float(w) - 156.f; }
inline PlayerRect playerRect(int w, int h, int id) {
    const float left = playerLeft(w), top = float(h) - 54.f;
    if (id == 11)
        return {left, top, 56, 44};
    if (id == 12)
        return {left + 56, top, 88, 44};
    return {0, 0, 0, 0};
}
inline int playerHit(int w, int h, float x, float y) {
    for (int id : {11, 12}) {
        auto r = playerRect(w, h, id);
        if (x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)
            return id;
    }
    return 0;
}
template <class UI> void drawPlayerPart(UI &ui, int id, float x, float y, bool paused, int speed) {
    if (id == 11) {
        ui.sprite("player", x, y - 4, 144, 54);
        ui.sprite(paused ? "play-icon" : "pause-icon", x + 7, y, 44, 44);
    } else if (id == 12) {
        ui.sprite("forward-icon", x + 11, y + 11, 24, 22);
        ui.text(std::to_string(speed) + "x", x + 55, y + 22, 19, 35, 0xfff4d2ff);
    }
}
} // namespace wild
