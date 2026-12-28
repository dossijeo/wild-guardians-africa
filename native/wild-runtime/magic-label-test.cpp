#define WILD_HUD_TEST 1
#include "world-controls.h"
#include <iostream>
#include <stdexcept>
float WorldFrame::heightAt(float, float) const { return 0; }
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
float width(const WildUI &ui, const std::string &s, float size) {
    float advance = 0, minX = 0, maxX = 0;
    for (unsigned char cp : s) {
        auto it = ui.entries.find("b" + std::to_string(cp));
        check(it != ui.entries.end(), "missing glyph");
        auto &g = it->second;
        minX = std::min(minX, advance + g.bearingX);
        maxX = std::max(maxX, advance + g.bearingX + float(g.w));
        advance += g.advance;
        maxX = std::max(maxX, advance);
    }
    return (maxX - minX) * size / 64.f;
}
int main() {
    try {
        WildUI ui;
        check(ui.load(), "atlas");
        for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}})
            for (bool en : {false, true}) {
                WorldFrame f;
                Campaign g;
                Preferences p;
                p.english = en;
                WorldControls c;
                c.resize(size.first, size.second);
                c.open(f, g, p);
                c.live.active = true;
                wild::HudActions actions{size.first,size.second,true};
                const auto rect=actions.rect(actions.energyId);
                const auto &ready=ui.entries.at("energy-ready");
                auto button=[&](int charge,bool usable,bool pressed) {
                    ui.begin();
                    actions.draw(ui,actions.energyId,en,charge,usable,false,pressed);
                    check(!ui.vertices.empty(),"missing meter");
                    const auto first=ui.vertices.front();
                    const bool raised=std::abs(first.u*ui.width-ready.x)<.01f &&
                                      std::abs(first.v*ui.height-ready.y)<.01f;
                    check(raised==(usable && charge==100),"awakening availability");
                    if (raised) for (const auto &v:ui.vertices)
                        check(v.x>=rect.x-.1f && v.x<=rect.x+rect.w+.1f &&
                              v.y>=rect.y-1 && v.y<=rect.y+rect.h+3,"button outside target");
                    return first;
                };
                button(99,true,false);
                button(100,false,false);
                const auto raised=button(100,true,false), pressed=button(100,true,true);
                check(pressed.y>raised.y && pressed.r<raised.r &&
                      actions.hit(rect.x+rect.w/2,rect.y+rect.h/2)==23,"press feedback");
                auto items = c.testControls();
                auto it = std::find_if(items.begin(), items.end(), [](auto &r) { return int(r[0]) == 21; });
                check(it != items.end(), "magic button");
                bool portrait = size.second > size.first * 1.08f;
                const auto label = en ? "Powers" : "Magias";
                float font = portrait ? 14 : (*it)[3]*.106f, max = (*it)[3] * (portrait ? .81f : .48f);
                check(width(ui, label, font) <= max * 1.03f, "label shrinks");
                ui.begin();
                c.draw(ui);
                check(!ui.vertices.empty(), "hud draw");
                SDL_Event key{};
                key.type = SDL_EVENT_KEY_DOWN;
                key.key.key = SDLK_M;
                c.event(key);
                auto sheet = c.testControls();
                check(std::any_of(sheet.begin(), sheet.end(), [](auto &r) { return int(r[0]) == 110; }),
                      "M did not open powers");
                ui.begin();
                c.draw(ui);
                check(!ui.vertices.empty(), "sheet draw");
                for (auto &v : ui.vertices)
                    check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.y >= -1 &&
                              v.x <= size.first + 1 && v.y <= size.second + 1,
                          "outside");
                std::cout << size.first << "x" << size.second << " " << (en ? "en" : "es") << " PASS\n";
            }
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
