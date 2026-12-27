#pragma once
#include "wild-ui.h"
#include "hud-header.h"
#include "hud-player.h"
#include <algorithm>
#include <string>
namespace wild {
struct HudActions {
    struct Rect {
        float x, y, w, h;
        bool hit(float px, float py) const { return px >= x && py >= y && px < x + w && py < y + h; }
    };
    int width, height;
    bool extra;
    HudActions(int w, int h, bool e) : width(w), height(h), extra(e) {}
    Rect rect(int id) const {
        const float W = float(width), H = float(height);
        const bool portrait = H > W * 1.08f;
        if (id == 10)
            return {W - 56, 8, 48, 48};
        if (id == 23) {
            auto h = hudHeaderLayout(width, height);
            if (W - 56 - h.energyX() >= 180)
                return {h.energyX(), h.cy - 28, 174, 56};
            float side = std::min(100.f, (W - 178.f) * .5f), left = playerLeft(width);
            if (extra)
                left -= side + 7;
            return {left - 7 - side, H - 54, side, 44};
        }
        int n = id == 17 ? 0 : id == 13 ? 1 : id == 14 ? 2 : id == 21 ? 3 : -1;
        if (n < 0)
            return {0, 0, 0, 0};
        float aw = portrait ? std::clamp(W * .20f, 60.f, 82.f) : std::clamp(W * .138f, 96.f, 128.f);
        float ah = portrait ? aw / .715f : aw / 2.17f;
        const float gap = 4;
        // Fit between the menu and the playback row when vertical space is tight.
        ah = std::min(ah, std::max(0.f, (H - 54.f - 72.f - 3 * gap) / 4));
        float top = std::max(72.f, std::min((H - 4 * ah - 3 * gap) * .5f, H - 4 * ah - 3 * gap - 60));
        return {W - aw - 10, top + n * (ah + gap), aw, ah};
    }
    int hit(float x, float y) const {
        for (int id : {23, 21, 14, 13, 17, 10})
            if (rect(id).hit(x, y))
                return id;
        return 0;
    }
    void draw(WildUI &ui, int id, bool english, int energy, bool canBless, bool focus) const {
        auto r = rect(id);
        bool portrait = height > width * 1.08f;
        if (id == 10)
            ui.sprite("hud-menu", r.x, r.y, r.w, r.h);
        else if (id == 13 || id == 14 || id == 17 || id == 21) {
            std::string key = id == 13 ? "build" : id == 14 ? "grow" : id == 21 ? "magic" : "home";
            ui.sprite("hud-" + key + (portrait ? "-portrait" : "-landscape"), r.x, r.y, r.w, r.h);
            const char *text = id == 21   ? (english ? "Powers" : "Magias")
                               : id == 13 ? (english ? "Build" : "Construir")
                               : id == 14 ? (english ? "Grow" : "Cultivar")
                                          : (english ? "Back" : "Volver");
            ui.text(text, r.x + r.w * (portrait ? .5f : .65f), r.y + r.h * (portrait ? .72f : .55f),
                    portrait ? 14 : 15,
                    r.w * (portrait   ? .86f
                           : id == 21 ? .58f
                                      : .48f),
                    0xfff4d2ff);
        } else if (id == 23 && r.w > 100) {
            float cy = hudHeaderLayout(width, height).cy;
            ui.sprite(canBless ? "energy-ready" : "energy-base", r.x, r.y, r.w, r.h);
            ui.sprite("hud-energy", r.x + 1, cy - 22, 52, 45);
            ui.sprite("energy-fill", r.x + 54, cy - 1, 108.f * energy / 100.f, 15);
            ui.text(english ? "Awakening" : "Despertar", r.x + 108, cy - 12, 14, 104, 0xffdb94ff);
            ui.text(std::to_string(energy) + " / 100", r.x + 108, cy + 6.5f, 13, 104, 0xfff4d2ff);
        } else if (id == 23) {
            ui.sprite(canBless ? "primary" : "button", r.x, r.y, r.w, r.h,
                      canBless ? 0xffffffff : 0x888888bb);
            if (focus)
                ui.sprite("focus", r.x, r.y, r.w, r.h);
            ui.text((english ? "Awaken " : "Despertar ") + std::to_string(energy), r.x + r.w / 2,
                    r.y + r.h / 2, 17, r.w * .84f, 0xfff4d2ff);
            return;
        } else
            return;
        if (focus)
            ui.sprite("focus", r.x, r.y, r.w, r.h);
    }
};
} // namespace wild
