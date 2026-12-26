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
            check(ui.calls.size() == 6, "count");
            check(ui.calls[0].id == "hud-clock" && ui.calls[1].id == "hud-money" &&
                      ui.calls[2].id == "hud-days",
                  "sprites");
            check(ui.calls[3].id == "07:05" && ui.calls[4].id == "1,3K" && ui.calls[5].id == "Día 7",
                  "ES text");
            check(ui.calls[1].x == l.moneyX() && ui.calls[2].x == l.daysX() && ui.calls[0].w == l.clockW,
                  "shared layout");
            check(ui.calls[3].color == 0xfff4d2ff, "color");
            Fake en;
            drawHudHeader(en, wh.first, wh.second, 7, 600, 1250, true);
            check(en.calls[3].id == "07:05" && en.calls[4].id == "1.3K" && en.calls[5].id == "Day 7",
                  "EN text");
        }
        std::cout << "PASS HUD geometry text and locale\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
