#pragma once
#include "wild-ui.h"
#include "hud-header.h"
#include "hud-player.h"
#include <algorithm>
#include <iterator>
#include <string>
namespace wild {
struct HudActions {
    struct Rect {
        float x, y, w, h;
        bool hit(float px, float py) const { return px >= x && py >= y && px < x + w && py < y + h; }
    };
    // Draw and keyboard order. The energy control follows the playback row.
    static constexpr int column[] = {10, 17, 13, 14, 21};
    static constexpr int energyId = 23;
    static constexpr bool member(int id) {
        for (int item : column) if (item == id) return true;
        return id == energyId;
    }
    static constexpr int guidedAction(int tool) {
        return tool == 1 ? 13 : tool == 2 ? 14 : 0;
    }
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
        if (rect(energyId).hit(x, y)) return energyId;
        for (auto it = std::rbegin(column); it != std::rend(column); ++it)
            if (rect(*it).hit(x, y)) return *it;
        return 0;
    }
    // The notice and controls share the header and leave the right column
    // free, including when the energy control moves down on a narrow screen.
    struct Placement {
        Rect cancel, accept, hint;
    };
    Placement placement(bool offerSite) const {
        const float y = hudHeaderLayout(width, height).bottom() + 8;
        // Keep the central area clear for the pointing guardian beside the site.
        const float edge = std::min(rect(17).x - 12, std::max(214.f, width * .40f));
        return {{12, y, 110, 44},
                offerSite ? Rect{128, y, std::min(175.f, edge - 128), 44} : Rect{},
                {12, y + 52, std::min(304.f, edge - 12), 39}};
    }
    bool groundAt(float x, float y, const Placement &p) const {
        return x >= 0 && x < width && y > hudHeaderLayout(width, height).bottom() && y < height &&
               !p.cancel.hit(x, y) && !p.accept.hit(x, y) && !p.hint.hit(x, y);
    }
    static const char *instruction(int tool, bool en, bool rejected = false) {
        if (rejected) return en ? "Try another spot" : "Prueba en otro lugar";
        return tool == 2 ? (en ? "Tap the ground to plant" : "Pulsa el suelo para sembrar")
                         : (en ? "Tap the ground to build" : "Pulsa el suelo para construir");
    }
    static void drawHint(WildUI &ui, Rect r, const std::string &text) {
        ui.sprite("panel", r.x, r.y, r.w, r.h);
        ui.text(text, r.x + r.w / 2, r.y + r.h / 2, 15, r.w - 38, 0xffedc6ff);
    }
    static void drawPlacementButton(WildUI &ui, Rect r, bool accept, int tool, bool en, bool focused,
                                    bool primary = false) {
        if (r.w <= 0) return;
        const char *text = !accept ? (en ? "Cancel" : "Cancelar")
                           : tool == 2 ? (en ? "Plant here" : "Sembrar aquí")
                                       : (en ? "Recommended site" : "Lugar recomendado");
        ui.sprite(primary ? "primary" : "button", r.x, r.y, r.w, r.h);
        if (focused) ui.sprite("focus", r.x, r.y, r.w, r.h);
        ui.text(text, r.x + r.w / 2, r.y + r.h / 2, 17, r.w * .84f, 0xfff4d2ff);
    }
    void drawGuided(WildUI &ui, bool en, int energy, int tool) const {
        if (!tool || width < 320 || height < 240) return;
        const int active = guidedAction(tool);
        auto item = [&](int id) {
            const auto begin = ui.vertices.size();
            draw(ui, id, en, energy, false, active == id);
            if (active != id)
                for (auto k = begin; k < ui.vertices.size(); ++k) ui.vertices[k].a *= .48f;
        };
        for (int id : column) item(id);
        item(energyId);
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
