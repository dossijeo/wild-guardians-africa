#pragma once
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>
struct HudHeaderLayout {
    float clockW, moneyW, cy;
    float moneyX() const { return 16 + clockW; }
    float daysX() const { return moneyX() + moneyW + 6; }
    float energyX() const { return daysX() + moneyW + 10; }
    float bottom() const {
        return std::max({56.f, cy + moneyW * 95 / 376, cy + clockW * 283 / 564 * .23f});
    }
};
inline HudHeaderLayout hudHeaderLayout(int width, int height) {
    const float w = float(width);
    const bool portrait = height > w * 1.08f;
    float cw = portrait ? std::clamp(w * .285f, 90.f, 121.f) : 184.f * std::clamp(w / 1000, .64f, .78f);
    float mw = portrait ? std::clamp(w * .30f, 96.f, 132.f) : 173.f * std::clamp(w / 1000, .64f, .78f);
    float scale = std::min(1.f, (w - 84) / (cw + 2 * mw));
    cw *= scale;
    mw *= scale;
    return {cw, mw, 8 + std::max(cw * 283 / 564 * .77f, std::max(mw * 190 / 376, 48.f) / 2)};
}
template <class UI>
inline void drawHudHeader(UI &ui, int width, int height, int day, double time, int money, bool english) {
    auto layout = hudHeaderLayout(width, height);
    const auto [clockW, moneyW, cy] = layout;
    float clockH = clockW * 283 / 564, plateH = moneyW * 190 / 376;
    float cx = 10, mx = layout.moneyX(), dx = layout.daysX();
    ui.sprite("hud-clock", cx, cy - clockH * .77f, clockW, clockH);
    ui.sprite("hud-money", mx, cy - moneyW * 180 / 384 / 2, moneyW, moneyW * 180 / 384);
    ui.sprite("hud-days", dx, cy - plateH / 2, moneyW, plateH);
    int minutes = int(425 + std::clamp(time, 0., 600.) * 2.4) % 1440;
    char clock[8];
    std::snprintf(clock, sizeof(clock), "%02d:%02d", minutes / 60, minutes % 60);
    ui.text(clock, cx + clockW * .51f, cy + clockH * .03f, std::min(22.f, clockW * .17f), clockW * .46f,
            0xfff4d2ff);
    std::string balance = std::to_string(money);
    if (money >= 1000) {
        const int tenths = int((int64_t(money) + 50) / 100);
        balance = std::to_string(tenths / 10);
        if (tenths % 10)
            balance += (english ? "." : ",") + std::to_string(tenths % 10);
        balance += "K";
    }
    ui.text(balance, mx + moneyW * .65f, cy, std::min(20.f, moneyW * .17f), moneyW * .5f, 0xfff4d2ff);
    ui.text((english ? "Day " : "Día ") + std::to_string(day), dx + moneyW * .67f, cy,
            std::min(17.f, moneyW * .17f), moneyW * .53f, 0xfff4d2ff);
}
