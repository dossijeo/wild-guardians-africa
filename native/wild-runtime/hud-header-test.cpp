#include "hud-header.h"
#include <vector>
#include <stdexcept>
#include <iostream>
#include <cmath>
struct Call {
    std::string id;
    float x, y, w, h;
    uint32_t color;
};
struct Fake {
    std::vector<Call> calls;
    void sprite(const std::string &s, float x, float y, float w, float h) {
        calls.push_back({s, x, y, w, h, 0});
    }
    void text(const std::string &s, float x, float y, float size, float max, uint32_t color) {
        calls.push_back({s, x, y, size, max, color});
    }
};
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
int main() {
    try {
        for (auto wh : {std::pair<int, int>{390, 844}, {740, 360}, {1280, 720}}) {
            auto l = hudHeaderLayout(wh.first, wh.second);
            Fake ui;
            drawHudHeader(ui, wh.first, wh.second, 7, 0, 1250, false);
            check(ui.calls.size() == 10 && ui.calls[0].id == "hud-rail" &&
                  ui.calls[1].id == "hud-clock" && ui.calls[4].id == "hud-coin" &&
                  ui.calls[6].id == "hud-days", "shared adaptive header");
            check(ui.calls[7].id == "07:05" && ui.calls[8].id == "1,3K" && ui.calls[9].id == "Día 7",
                  "ES text");
            check(ui.calls[3].x == l.moneyX() && ui.calls[5].x == l.daysX() &&
                  ui.calls[0].w == wh.first - 2*l.margin(), "shared layout");
            check(ui.calls[7].color == 0xffe6b5ff, "clock color");
            Fake before, after;
            drawHudHeader(before, wh.first, wh.second, 7, 539.999999, 1250, false, {360, 720});
            drawHudHeader(after, wh.first, wh.second, 7, 540, 1250, false, {360, 720});
            check(before.calls[7].id == "23:59" && after.calls[7].id == "00:00", "calendar midnight");
            Fake en;
            drawHudHeader(en, wh.first, wh.second, 7, 600, 1250, true);
            check(en.calls[7].id == "07:05" && en.calls[8].id == "1.3K" && en.calls[9].id == "Day 7",
                  "EN text");
        }
        const auto standard = hudHeaderLayout(1280,720), wide = hudHeaderLayout(1680,720);
        check(standard.meter() && !hudHeaderLayout(390,844).meter() &&
              standard.energyX() == wide.energyX() && wide.energyWidth() - standard.energyWidth() == 400 &&
              wide.menuCenter() - standard.menuCenter() == 400, "horizontal extension");
        std::cout << "PASS HUD geometry text and locale\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
