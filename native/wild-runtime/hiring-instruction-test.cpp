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
// Width calculation mirrors WildUI::text using the actual atlas glyphs.
float glyphWidth(const WildUI &ui, const std::string &str, float font) {
    float advance = 0, minX = 0, maxX = 0;
    for (std::size_t i = 0; i < str.size();) {
        unsigned char c = str[i++];
        std::uint32_t cp = c;
        if (c >= 0xc2 && c <= 0xdf && i < str.size())
            cp = ((c & 31) << 6) | (static_cast<unsigned char>(str[i++]) & 63);
        else if (c >= 0xe0 && c <= 0xef && i + 1 < str.size()) {
            cp = (c & 15) << 12;
            cp |= (static_cast<unsigned char>(str[i++]) & 63) << 6;
            cp |= static_cast<unsigned char>(str[i++]) & 63;
        }
        if (cp == 32) {
            advance += 64 * .27f;
            continue;
        }
        auto it = ui.entries.find("b" + std::to_string(cp));
        if (it == ui.entries.end())
            it = ui.entries.find("b63");
        if (it == ui.entries.end())
            continue;
        const auto &g = it->second;
        minX = std::min(minX, advance + g.bearingX);
        maxX = std::max(maxX, advance + g.bearingX + float(g.w));
        advance += g.advance;
        maxX = std::max(maxX, advance);
    }
    return (maxX - minX) * font / 64.f;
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
    c.live.message = en ? "Insufficient funds" : "Saldo insuficiente";
    c.setHiringInstruction(text);
    ui.begin();
    c.draw(ui);
    check(!ui.vertices.empty(), "no real draw vertices");
    for (const auto &v : ui.vertices)
        check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.y >= -1 && v.x <= w + 1 &&
                  v.y <= h + 1,
              "draw outside viewport");
    check(c.testHiringPages() >= 1, "tutorial pages missing");
    if (c.testCompactHiring())
        check(c.testHiringPages() == (c.testHiringLines().size() + 1) / 2, "compact paging density");
    if ((w == 1280 && h == 720) || (w == 740 && h == 360) || (w == 390 && h == 844))
        check(c.testHiringPages() == 1, "previous single-page layout changed");
    std::string all;
    for (auto &line : c.testHiringLines()) {
        if (!all.empty())
            all += ' ';
        all += line;
    }
    check(all == normalize(text), "text truncated");
    const auto textBox = c.testHiringInstructionRect();
    const float font = h < 450 ? 13.f : 14.f;
    const float maxText = textBox[2] - (c.testCompactHiring() ? 104.f : 12.f);
    for (const auto &line : c.testHiringLines())
        check(glyphWidth(ui, line, font) <= maxText * 1.03f, "instruction shrinks below intended font");
    const auto box = c.testHiringInstructionRect();
    check(box[0] >= 0 && box[1] >= 0 && box[0] + box[2] <= w && box[1] + box[3] <= h,
          "instruction outside viewport");
    const char *namesEs[] = {"Hombre joven", "Mujer joven", "Hombre mayor", "Mujer mayor"};
    const char *namesEn[] = {"Young man", "Young woman", "Older man", "Older woman"};
    for (int i = 0; i < 4; i++) {
        auto tile = c.testHiringTile(i);
        check(!overlap(box, tile), "instruction covers card");
        if (c.testCompactHiring()) {
            auto label = std::string(en ? namesEn[i] : namesEs[i]);
            auto wage = std::to_string(i < 2 ? 40 : 30) + "/d";
            check(glyphWidth(ui, label, 12) <= (tile[2] - 16) * 1.03f, "compact profile label too small");
            check(glyphWidth(ui, wage, 11) <= (tile[2] - 100) * 1.03f, "compact wage too small");
        }
    }
    check(box[1] + box[3] <= c.testHiringFooter() - (c.testCompactHiring() ? 21.f : 40.f),
          "instruction covers feedback");
    auto status = c.testHiringStatusRects();
    check(!overlap(status[0], status[1]), "notice covers cost");
    check(!overlap(box, status[0]) && !overlap(box, status[1]), "notice or cost covers instruction");
    if (c.testCompactHiring()) {
        const std::string cost = en ? "Cost 140  ·  Balance 600" : "Coste 140  ·  Saldo 600";
        check(glyphWidth(ui, cost, 13) <= status[0][2] * 1.03f, "cost shrinks");
        check(glyphWidth(ui, c.live.message, 12) <= status[1][2] * 1.03f, "warning shrinks");
    }
    auto items = c.testControls();
    for (std::size_t i = 0; i < items.size(); ++i) {
        auto a = items[i];
        check(a[1] >= 0 && a[2] >= 0 && a[1] + a[3] <= w && a[2] + a[4] <= h, "control outside viewport");
        for (std::size_t j = 0; j < i; ++j) {
            auto b = items[j];
            check(!overlap({a[1], a[2], a[3], a[4]}, {b[1], b[2], b[3], b[4]}), "controls overlap");
        }
    }
    if (c.testHiringPages() == 1)
        for (const auto &item : items)
            check(item[0] != 160 && item[0] != 161, "unnecessary paging controls");
    // A longer translation must still be readable without changing hiring choices.
    std::string extended = text;
    for (int i = 0; i < 7; ++i)
        extended += " " + text;
    c.setHiringInstruction(extended);
    ui.begin();
    c.draw(ui);
    check(!ui.vertices.empty(), "paged draw missing");
    for (const auto &v : ui.vertices)
        check(std::isfinite(v.x) && std::isfinite(v.y) && v.x >= -1 && v.y >= -1 && v.x <= w + 1 &&
                  v.y <= h + 1,
              "paged draw outside viewport");
    check(c.testHiringPages() > 1, "pagination absent");
    all.clear();
    for (auto &line : c.testHiringLines()) {
        if (!all.empty())
            all += ' ';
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
    // Exercise every actual + / - target and confirm, including compact geometry.
    auto touch = [&](int id) {
        auto controls = c.testControls();
        auto it = std::find_if(controls.begin(), controls.end(), [&](auto &v) { return int(v[0]) == id; });
        check(it != controls.end() && (*it)[3] >= 44 && (*it)[4] >= 44, "hiring touch target");
        SDL_Event e{};
        e.type = SDL_EVENT_FINGER_DOWN;
        e.tfinger.fingerID = 111;
        e.tfinger.x = ((*it)[1] + 22) / w;
        e.tfinger.y = ((*it)[2] + 22) / h;
        c.event(e);
        e.type = SDL_EVENT_FINGER_UP;
        c.event(e);
    };
    const auto pages = c.testHiringPages();
    for (std::size_t n = 1; n < pages; ++n) {
        touch(161);
        check(c.testHiringPage() == n, "cannot reach next page");
    }
    for (std::size_t n = pages - 1; n > 0; --n) {
        touch(160);
        check(c.testHiringPage() == n - 1, "cannot reach previous page");
    }
    for (int id = 70; id < 74; id++)
        touch(id);
    check(c.crew == std::array<int, 4>{1, 1, 1, 1} && c.testHireCost() == 140,
          "four profile selection and cost");
    for (int id = 60; id < 64; id++)
        touch(id);
    check(c.crew == std::array<int, 4>{0, 0, 0, 0} && c.testHireCost() == 0, "four profile removal");
    touch(70);
    touch(80);
    check(c.action == "hire", "confirm not usable");
    c.action.clear();
    touch(84);
    auto confirm = c.testControls();
    check(std::any_of(confirm.begin(), confirm.end(), [](auto &v) { return int(v[0]) == 82; }),
          "back confirmation unavailable");
    touch(82);
    check(c.action.empty() && !c.back && c.crew[0] == 1, "back cancel changed selection");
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
        for (auto s :
             {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}, {320, 320}, {568, 320}, {375, 667}}) {
            run(s.first, s.second, es, false, ui);
            run(s.first, s.second, en, true, ui);
        }
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        return 1;
    }
}
