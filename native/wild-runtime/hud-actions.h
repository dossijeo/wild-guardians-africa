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
    Rect alert() const {
        const auto bar = hudHeaderLayout(width,height);
        const float s = std::max(.56f, bar.scale);
        return {bar.margin(), bar.bottom() + 23*bar.scale,
                std::min(232*s, rect(17).x - bar.margin() - 8), std::max(44.f, 68*s)};
    }
    Rect hire() const {
        const auto p = playerRect(width,height,11);
        const float side = std::min(std::max(96.f, 150*hudHeaderLayout(width,height).scale), (p.x - 24.f) * .5f);
        return {p.x - side - 7, p.y, side, p.h};
    }
    Rect rect(int id) const {
        const float W = float(width), H = float(height);
        const auto bar = hudHeaderLayout(width,height);
        const bool portrait = H > W * 1.08f;
        const float s = bar.scale;
        if (id == 10) {
            const float edge = std::max(48.f, 72*s);
            return {bar.menuCenter()-edge/2, bar.center()-edge/2, edge, edge};
        }
        if (id == 23) {
            if (bar.meter()) {
                const float h = std::max(44.f, 60*s);
                return {bar.energyX(), bar.center()-h/2, bar.energyWidth(), h};
            }
            auto button = hire();
            if (extra) button.x -= button.w + 7;
            return button;
        }
        int n = id == 17 ? 0 : id == 13 ? 1 : id == 14 ? 2 : id == 21 ? 3 : -1;
        if (n < 0) return {};
        const float aw = portrait ? std::clamp(W * .20f, 60.f, 82.f) : std::max(96.f, 172*s);
        const float gap = portrait ? 5.f : 4*s;
        const float top = bar.bottom()+8, bottom = playerRect(width,height,11).y-8;
        const float ah = std::min(portrait ? aw / .715f : std::max(44.f, 76*s),
                                  std::max(0.f,(bottom-top-3*gap)/4));
        const float span = ah*4 + gap*3;
        const float y = std::clamp((H-span)/2, top, std::max(top,bottom-span));
        return {W - aw - bar.margin(), y + n*(ah+gap), aw, ah};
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
    // A compact portrait launches above the lower left corner. Keep
    // the instruction below it and the middle of the field tappable.
    float headerBottom() const { return hudHeaderLayout(width,height).bottom(); }
    bool lowerHint() const { return width < 690 && height < 360; }
    Rect guideBounds() const {
        const auto controls = placement(true);
        return lowerHint() ? controls.accept : controls.hint;
    }
    Placement placement(bool offerSite) const {
        const float y = hudHeaderLayout(width, height).bottom() + 8;
        // Keep the central area clear for the pointing guardian beside the site.
        const float edge = std::min(rect(17).x - 12, std::max(214.f, width * .40f));
        return {{12, y, 110, 44},
                offerSite ? Rect{128, y, std::min(175.f, edge - 128), 44} : Rect{},
                {12, lowerHint() ? height - 94.f : y + 52, std::min(lowerHint() ? width*.34f-12 : 304.f, edge - 12), 39}};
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
        ui.sprite("notice", r.x, r.y, r.w, r.h);
        if (r.w < 188 && !text.empty()) {
            const auto middle = text.size()/2;
            auto split = text.rfind(' ', middle);
            const auto next = text.find(' ', middle);
            if (next != std::string::npos && (split == std::string::npos || next-middle < middle-split))
                split = next;
            if (split != std::string::npos) {
                ui.text(text.substr(0,split), r.x+r.w/2, r.y+12, 13, r.w-16, 0xffedc6ff);
                ui.text(text.substr(split+1), r.x+r.w/2, r.y+27, 13, r.w-16, 0xffedc6ff);
                return;
            }
        }
        ui.text(text, r.x + r.w / 2, r.y + r.h / 2, 15, r.w - 38, 0xffedc6ff);
    }
    static void drawPlacementButton(WildUI &ui, Rect r, bool accept, int tool, bool en, bool focused,
                                    bool primary = false, bool finish = false) {
        if (r.w <= 0) return;
        const char *text = finish ? (en ? "Finish" : "Terminar")
                           : !accept ? (en ? "Cancel" : "Cancelar")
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
    void draw(WildUI &ui, int id, bool english, int energy, bool canBless, bool focus, bool pressed = false) const {
        auto r = rect(id);
        bool portrait = height > width * 1.08f;
        const auto bar = hudHeaderLayout(width,height);
        const float s = bar.scale;
        if (id == 10)
            ui.sprite("hud-options", bar.menuCenter()-36*s, bar.center()-36*s, 72*s, 77*s);
        else if (id == 13 || id == 14 || id == 17 || id == 21) {
            std::string key = id == 13 ? "build" : id == 14 ? "grow" : id == 21 ? "magic" : "home";
            const float inset = portrait ? 0.f : r.h * .069f;
            ui.sprite("hud-" + key + (portrait ? "-portrait" : "-landscape"), r.x, r.y+inset, r.w, r.h-2*inset);
            const char *text = id == 21   ? (english ? "Powers" : "Magias")
                               : id == 13 ? (english ? "Build" : "Construir")
                               : id == 14 ? (english ? "Grow" : "Cultivar")
                                          : (english ? "Back" : "Volver");
            const float cx = r.x + r.w * (portrait ? .5f : .609f), cy = r.y + r.h * (portrait ? .625f : .535f);
            const float font = portrait ? 14.f : r.w*.106f, maxWidth = r.w*(portrait ? .81f : .48f);
            ui.text(text, cx, cy + font*.075f, font, maxWidth, 0x321107cd);
            ui.text(text, cx, cy, font, maxWidth, 0xffe6b5ff);
        } else if (id == energyId && energy >= 100 && canBless) {
            // The complete meter is still one target. Pressing lowers the
            // stone but leaves its hit rectangle and keyboard focus fixed.
            const bool top = bar.meter();
            const float h = top ? 56*s : r.h;
            const float y = r.y + (r.h-h)*.5f + (pressed ? h*.052f : 0.f);
            const float x = r.x + (top ? 16*s : 0.f), w = r.x+r.w-x;
            const float cy = y+h*.46f;
            ui.sprite("energy-ready", x, y, w, h, pressed ? 0xdbc2edff : 0xffffffff);
            if (top) ui.sprite("hud-energy", r.x, cy-27*s, 60*s, 54*s);
            const float left = top ? x+49*s : x+h*.15f;
            const float right = x+w-h*.55f;
            const bool broad = top && right-left >= 324*s;
            auto label = [&](const char *str,float tx,float ty,float size,float limit) {
                ui.text(str,tx,ty+size*.09f,size,limit,0x310d46ff);
                ui.text(str,tx,ty,size,limit,0xfff4ceff);
            };
            if (broad) {
                const float end = right-100*s;
                label(english ? "ACTIVATE AWAKENING" : "ACTIVAR DESPERTAR",
                      (left+end)*.5f,cy,21*s,std::min(300*s,end-left-6*s));
                label("100/100",right-49*s,cy,17*s,84*s);
            } else {
                label(top ? (english ? "ACTIVATE AWAKENING" : "ACTIVAR DESPERTAR")
                          : (english ? "Awaken" : "Activar"),
                      (left+right)*.5f,cy-h*.128f,h*.31f,right-left);
                label("100/100",(left+right)*.5f,cy+h*.16f,h*.235f,right-left);
            }
        } else if (id == 23 && bar.meter()) {
            const float cy = bar.center(), x = r.x + 45*s, w = r.w - 45*s;
            ui.sprite("energy-base", x, cy - 3*s, w, 26*s);
            ui.sprite("energy-fill", x + 4*s, cy + s, (w - 8*s)*std::clamp(energy,0,100)/100.f, 18*s);
            ui.sprite("hud-energy", r.x, cy - 28*s, 60*s, 54*s);
            ui.text(english ? "AWAKENING" : "DESPERTAR", x + w/2, cy - 15*s, 17*s, w - 24*s, 0xffdc9eff);
            const auto value = std::to_string(energy) + " / 100";
            ui.text(value, x + w/2, cy + 10*s, 16*s, w - 32*s, 0xfff1d5ff);
        } else if (id == 23) {
            const float cy = r.y+r.h/2, unit = r.h/44;
            ui.sprite("notice", r.x, r.y, r.w, 47*unit);
            ui.text(english ? "Awaken" : "Despertar", r.x+r.w/2, cy-8*unit, 13*unit, r.w*.8f, 0xffe6b5ff);
            ui.sprite("energy-base", r.x+7, cy, r.w-14, 17*unit);
            ui.sprite("energy-fill", r.x+10, cy+3*unit, (r.w-20)*std::clamp(energy,0,100)/100.f, 11*unit);
            ui.text(std::to_string(energy)+"/100", r.x+r.w/2, cy+8*unit, 11*unit, r.w-23, 0xfff1d5ff);
        } else return;
        if (focus)
            ui.sprite("focus", r.x, r.y, r.w, r.h);
    }
};
} // namespace wild
