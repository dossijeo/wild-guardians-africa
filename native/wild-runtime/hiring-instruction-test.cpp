#define WILD_HUD_TEST 1
#include "world-controls.h"
#include <algorithm>
#include <iostream>
#include <sstream>
#include <stdexcept>
float WorldFrame::heightAt(float, float) const { return 0; }
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
using Rect = std::array<float, 4>;
bool overlap(Rect a, Rect b) {
    return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
}
std::string normalize(const std::string &s) {
    std::istringstream input(s);
    std::string word, out;
    while (input >> word) {
        if (!out.empty())
            out += ' ';
        out += word;
    }
    return out;
}
void run(int w, int h, const std::string &text, bool en, WildUI &ui) {
    WorldFrame frame;
    Campaign campaign;
    campaign.money = 600;
    Preferences p;
    p.english = en;
    WorldControls c;
    c.resize(w, h);
    c.open(frame, campaign, p);
    c.live.active = true;
    c.live.hiring = true;
    c.setHiringInstruction(text);
    ui.begin();
    c.draw(ui);
    check(!ui.vertices.empty(), "no real draw vertices");
    for (const auto &v : ui.vertices)
        check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.y >= -1 && v.x <= w + 1 &&
                  v.y <= h + 1,
              "draw outside viewport");
    check(c.testHiringPages() == 1, "tutorial should fit on a single page");
    std::string all;
    for (auto &line : c.testHiringLines()) {
        if (!all.empty())
            all += ' ';
        all += line;
    }
    check(all == normalize(text), "text truncated");
    const auto box = c.testHiringInstructionRect();
    check(box[0] >= 0 && box[1] >= 0 && box[0] + box[2] <= w && box[1] + box[3] <= h,
          "instruction outside viewport");
    for (int i = 0; i < 4; i++)
        check(!overlap(box, c.testHiringTile(i)), "instruction covers card");
    check(box[1] + box[3] <= c.testHiringFooter() - 40, "instruction covers feedback");
    auto items = c.testControls();
    for (std::size_t i = 0; i < items.size(); ++i) {
        auto a = items[i];
        check(a[1] >= 0 && a[2] >= 0 && a[1] + a[3] <= w && a[2] + a[4] <= h, "control outside viewport");
        for (std::size_t j = 0; j < i; ++j) {
            auto b = items[j];
            check(!overlap({a[1], a[2], a[3], a[4]}, {b[1], b[2], b[3], b[4]}), "controls overlap");
        }
    }
    for (const auto &item : items)
        check(item[0] != 160 && item[0] != 161, "unnecessary paging controls");
    // A longer translation must still be readable without changing hiring choices.
    std::string extended = text;
    for (int i = 0; i < 7; ++i) extended += " " + text;
    c.setHiringInstruction(extended);
    check(c.testHiringPages() > 1, "pagination absent");
    all.clear();
    for (auto &line : c.testHiringLines()) {
        if (!all.empty()) all += ' ';
        all += line;
    }
    check(all == normalize(extended), "paged text truncated");
    items = c.testControls();
    int prev = 0, next = 0;
    std::array<float, 5> nextRect{};
    for (const auto &item : items) {
        if (item[0] == 160)
            prev++;
        if (item[0] == 161) {
            next++;
            nextRect = item;
        }
        if (item[0] == 80 || item[0] == 84)
            check(!overlap(box, {item[1], item[2], item[3], item[4]}), "instruction covers footer");
    }
    check(prev == 1 && next == 1, "page controls missing");
    check(nextRect[3] >= 44 && nextRect[4] >= 44, "touch size");
    const auto before = c.crew;
    SDL_Event finger{};
    finger.type = SDL_EVENT_FINGER_DOWN;
    finger.tfinger.fingerID = 71;
    finger.tfinger.x = (nextRect[1] + 22) / w;
    finger.tfinger.y = (nextRect[2] + 22) / h;
    c.event(finger);
    finger.type = SDL_EVENT_FINGER_UP;
    c.event(finger);
    check(c.testHiringPage() == 1 && c.crew == before && c.action.empty(), "touch changed hiring");
    SDL_Event key{};
    key.type = SDL_EVENT_KEY_DOWN;
    key.key.key = SDLK_TAB;
    for (int i = 0; i < 32 && c.testLiveFocus() != 160; i++)
        c.event(key);
    check(c.testLiveFocus() == 160, "previous not keyboard reachable");
    key.key.key = SDLK_RETURN;
    c.event(key);
    check(c.testHiringPage() == 0 && c.crew == before && c.action.empty(), "keyboard changed hiring");
    c.setHiringInstruction("");
    check(c.testHiringPages() == 0, "clear instruction");
    for (const auto &item : c.testControls())
        check(item[0] != 160 && item[0] != 161, "inactive controls");
    c.live.hiring = false;
    c.live.extra = true;
    key.key.key = SDLK_H;
    c.event(key);
    for (const auto &item : c.testControls())
        check(item[0] != 160 && item[0] != 161, "extra has subtitle controls");
    std::cout << w << "x" << h << " " << (en ? "en" : "es") << " PASS\n";
}
int main() {
    try {
        const std::string es =
            "Sembrar es prometer; cuidar es cumplir. Tras plantar se abrirá sola la ventana para contratar. "
            "Ajusta los cuatro perfiles a tus monedas; pagarás una vez al confirmar. Los trabajadores se "
            "repartirán entre centros y atenderán cada tarea por turno.";
        const std::string en = "Sowing makes a promise; tending keeps it. After planting, the hiring window "
                               "opens by itself. Choose among four profiles within your means; pay wages "
                               "once on confirmation. Workers spread among centres, taking tasks in order.";
        WildUI ui;
        check(ui.load(), "real atlas unavailable");
        for (auto s : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
            run(s.first, s.second, es, false, ui);
            run(s.first, s.second, en, true, ui);
        }
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
