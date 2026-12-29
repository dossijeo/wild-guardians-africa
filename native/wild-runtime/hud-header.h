#pragma once
#include "simulation-time.h"
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>

// Exploration and old comparison captures have no campaign calendar.
struct HudClock {
    int dawnMinute = 425, cycleSeconds = 600;

    int minuteAt(double time) const {
        const auto elapsed = wild::simtime::ticks(std::clamp(time, 0., double(cycleSeconds)));
        return (dawnMinute + int(elapsed * 1440 / (cycleSeconds * wild::simtime::second))) % 1440;
    }
};

// Logical units after UiSpace. Stretch only the central reservoir when
// the aspect ratio changes. A narrow portrait keeps the charge in the footer.
struct HudHeaderLayout {
    float width, scale;
    float margin() const { return 24 * scale; }
    float center() const { return 60 * scale; }
    float menuCenter() const { return width - 60 * scale; }
    float moneyX() const { return 224 * scale; }
    float daysX() const { return 388 * scale; }
    float energyX() const { return 551 * scale; }
    float energyWidth() const { return width - 824 * scale; }
    bool meter() const { return energyWidth() >= 230 * scale; }
    float bottom() const { return std::max(49.f, 96 * scale); }
};
inline HudHeaderLayout hudHeaderLayout(int width, int height) {
    const float w = float(width);
    const float size = height > w * 1.08f ? w / 640 : std::min(w / 1280, height / 720.f);
    return {w, std::min(w / 650, std::clamp(size, .56f, 1.75f))};
}
template <class UI>
inline void drawHudHeader(UI &ui, int width, int height, int day, double time, int money, bool english,
                          HudClock calendar = {}) {
    const auto layout = hudHeaderLayout(width, height);
    const float s = layout.scale, cy = layout.center(), mx = layout.moneyX(), dx = layout.daysX();
    ui.sprite("hud-rail", layout.margin(), 24*s, width - 2*layout.margin(), 77*s);
    ui.sprite("hud-clock", 38*s, 12*s, 156*s, 78*s);
    ui.sprite("hud-divider", 200*s, 32*s, 14*s, 56*s);
    ui.sprite("hud-inset", mx, 38*s, 138*s, 46*s);
    ui.sprite("hud-coin", mx + 3*s, 34*s, 48*s, 55*s);
    ui.sprite("hud-inset", dx, 38*s, 141*s, 46*s);
    ui.sprite("hud-days", dx + 4*s, 32*s, 44*s, 54*s);
    const int minutes = calendar.minuteAt(time);
    char clock[8];
    std::snprintf(clock, sizeof(clock), "%02d:%02d", minutes / 60, minutes % 60);
    ui.text(clock, 117*s, 74*s, 20*s, 78*s, 0xffe6b5ff);
    std::string balance = std::to_string(money);
    if (money >= 1000) {
        const int tenths = int((int64_t(money) + 50) / 100);
        balance = std::to_string(tenths / 10);
        if (tenths % 10)
            balance += (english ? "." : ",") + std::to_string(tenths % 10);
        balance += "K";
    }
    ui.text(balance, mx + 90*s, cy, 27*s, 78*s, 0xffe8bcff);
    ui.text((english ? "Day " : "Día ") + std::to_string(day), dx + 89*s, cy,
            25*s, 84*s, 0xffe8bcff);
}
