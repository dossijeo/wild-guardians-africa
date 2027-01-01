#include "tutorial-panel.h"
#include <fstream>
#include <iostream>
#include <cstring>
#include <vector>
#include <json.hpp>
struct Record {
    std::string id, variant, lang, text;
};
static bool check(bool v, const char *s) {
    if (!v)
        std::cerr << "FAIL " << s << '\n';
    return v;
}
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!check(!!(x), #x))                                                                               \
            return 1;                                                                                        \
    } while (false)
static unsigned u32(const unsigned char *p) {
    return p[0] | unsigned(p[1]) << 8 | unsigned(p[2]) << 16 | unsigned(p[3]) << 24;
}
static bool atlas(WildUI &ui, const char *path) {
    std::ifstream f(path, std::ios::binary);
    unsigned char h[20];
    if (!f.read((char *)h, 20))
        return false;
    ui.width = u32(h + 8);
    ui.height = u32(h + 12);
    unsigned count = u32(h + 16);
    if (count > 10000)
        return false;
    for (unsigned i = 0; i < count; i++) {
        unsigned char row[64];
        if (!f.read((char *)row, 64))
            return false;
        std::size_t n = 0;
        while (n < 36 && row[n])
            ++n;
        float a, b, c;
        unsigned u = u32(row + 52);
        std::memcpy(&a, &u, 4);
        u = u32(row + 56);
        std::memcpy(&b, &u, 4);
        u = u32(row + 60);
        std::memcpy(&c, &u, 4);
        ui.entries.emplace(std::string((char *)row, n), WildUI::Entry{u32(row + 36), u32(row + 40),
                                                                      u32(row + 44), u32(row + 48), a, b, c});
    }
    return true;
}
int main(int argc, char **argv) {
    CHECK(argc == 3);
    std::ifstream input(argv[2]);
    const auto index = nlohmann::json::parse(input);
    std::vector<Record> records;
    for (const auto &item : index.at("records"))
        records.push_back({item.at("id"), item.at("variant"), item.at("language"), item.at("text")});
    CHECK(records.size() == 40);
    WildUI ui;
    CHECK(atlas(ui, argv[1]));
    CHECK(ui.entries.count("panel"));
    CHECK(ui.entries.count("b65"));
    CHECK(ui.entries.count("b39"));
    ui.text("'", 100, 100, 18, 200);
    CHECK(!ui.vertices.empty());
    const auto apostrophe = ui.vertices.front();
    for (const char *quote : {"\u2018", "\u2019"}) {
        ui.begin();
        ui.text(quote, 100, 100, 18, 200);
        CHECK(!ui.vertices.empty());
        CHECK(ui.vertices.front().u == apostrophe.u && ui.vertices.front().v == apostrophe.v);
    }
    ui.begin();
    for (auto size : std::vector<std::pair<int, int>>{{1280, 720}, {740, 360}, {390, 844}, {320, 320}})
        for (const auto &record : records) {
            TutorialPresentation p;
            p.apply(TutorialView{record.id, record.variant, record.lang, record.text, true});
            TutorialPanel panel(p);
            const auto view = panel.prepare(size.first, size.second, 0, false);
            CHECK(view.reading && view.portrait().w == panel.guardian().w);
            CHECK(view.animateSpeech(false) && !view.animateSpeech(true));
            const auto hidden = panel.prepare(size.first, size.second, 0, true);
            CHECK(!hidden.reading && hidden.portrait().w == 0);
            CHECK(!hidden.animateSpeech(false) && !hidden.animateSpeech(true));
            CHECK(hidden.origin.x == view.origin.x && hidden.origin.y == view.origin.y);
            ui.begin();
            panel.draw(ui);
            CHECK(!ui.vertices.empty());
            auto rect = panel.panel(), button = panel.button();
            CHECK(rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= size.first &&
                  rect.y + rect.h <= size.second);
            CHECK(button.x >= rect.x && button.y + button.h <= rect.y + rect.h);
            CHECK(panel.pageCount() > 0);
            std::string collected;
            for (auto &page : panel.pages()) {
                CHECK(!page.empty());
                CHECK(panel.firstLine(page.size()) >= rect.y + panel.fontSize() * .5f);
                CHECK(panel.firstLine(page.size()) + (page.size() - 1) * panel.lineHeight() +
                          panel.fontSize() * .5f <
                      rect.y + rect.h);
                for (auto &line : page) {
                    if (!collected.empty())
                        collected += ' ';
                    collected += line;
                }
            }
            CHECK(collected == record.text);
            SDL_Event key{};
            key.type = SDL_EVENT_KEY_DOWN;
            key.key.key = SDLK_RETURN;
            for (int i = 1; i < panel.pageCount(); i++) {
                CHECK(!panel.event(key));
                CHECK(panel.page() == i);
            }
            auto request = panel.event(key);
            CHECK(request);
            CHECK(p.waiting());
            CHECK(!panel.event(key));
            CHECK(p.view()->text == record.text);
            CHECK(p.resolved(request->ticket));
            CHECK(p.view()->text == record.text);
        }
    for (const auto &record : records) {
        TutorialPresentation reading;
        reading.apply(TutorialView{record.id, record.variant, record.lang, record.text, true, true});
        TutorialPanel mobile(reading);
        mobile.setDensity(2.625f);
        const auto layout = mobile.prepare(2424, 1080, 2100, false);
        CHECK(layout.portrait().w >= 390 && mobile.fontSize() >= 38);
        CHECK(layout.origin.x >= 0 && layout.origin.x + layout.origin.w <= mobile.panel().x);
        CHECK(mobile.panel().x + mobile.panel().w < 2100 && mobile.skipButton().w > 120);
        CHECK(mobile.prepare(2424, 1080, 2100, true).origin.x == layout.origin.x);
        if (record.id == "basic.plant" || record.id == "basic.center") {
            TutorialPresentation p;
            p.apply(TutorialView{record.id, record.variant, record.lang, record.text, true, false});
            TutorialPanel narrated(p);
            for (float scale : {1.f, 2.625f}) {
                narrated.setDensity(scale);
                const bool phone = scale > 1;
                const auto shown = narrated.prepare(phone ? 2424 : 1280, phone ? 1080 : 720, phone ? 2100 : 0, false);
                CHECK(shown.reading && narrated.pageCount() == 1);
                CHECK(shown.menuTool == (record.id == "basic.center" ? 1 : 2));
                CHECK(narrated.panel().h <= (phone ? 1080 : 720) * .36f);
                CHECK(narrated.guardian().x >= 0);
            }
        }
        mobile.resize(960, 540, 778);
        CHECK(mobile.guardian().x >= 0 && mobile.panel().x + mobile.panel().w < 778);
        CHECK(mobile.panel().y > 0 && mobile.pageCount() > 0);
        const auto tap = [&](TutorialPanelRect rect) {
            SDL_Event e{};
            e.type = SDL_EVENT_FINGER_DOWN;
            e.tfinger.fingerID = 43;
            e.tfinger.x = (rect.x + rect.w * .5f) / 960;
            e.tfinger.y = (rect.y + rect.h * .5f) / 540;
            mobile.event(e);
            e.type = SDL_EVENT_FINGER_UP;
            return mobile.event(e);
        };
        if (mobile.pageCount() > 1) {
            CHECK(!tap(mobile.button()) && mobile.page() == 1);
            CHECK(!reading.waiting());
        }
        const auto skip = tap(mobile.skipButton());
        CHECK(skip && skip->skip && !skip->automatic && reading.pendingMatches(*skip));
        CHECK(!tap(mobile.button()));
        CHECK(reading.resolved(skip->ticket));
        {
            // Return to the phone surface and tap beyond the old 65 px hitbox.
            CHECK(mobile.prepare(2424, 1080, 2100, false).reading);
            const auto skip = mobile.skipButton();
            SDL_Event tap{};
            tap.type = SDL_EVENT_FINGER_DOWN;
            tap.tfinger.fingerID = 37;
            tap.tfinger.x = (skip.x + .8f * skip.w) / 2424.f;
            tap.tfinger.y = (skip.y + skip.h * .5f) / 1080.f;
            CHECK(!mobile.event(tap));
            tap.type = SDL_EVENT_FINGER_UP;
            auto dismissed = mobile.event(tap);
            CHECK(dismissed && dismissed->skip && !mobile.event(tap));
        }
    }
    TutorialPresentation p;
    p.apply(TutorialView{"intro", "", "es", "Texto", true});
    TutorialPanel panel(p);
    CHECK(!panel.prepare(319, 720, 0, false).reading);
    CHECK(!panel.prepare(1280, 239, 0, false).reading);
    CHECK(panel.prepare(1280, 720, 920, false).reading);
    CHECK(panel.panel().x + panel.panel().w <= 920.f);
    CHECK(panel.guardian().w > 200 && panel.fontSize() >= 20);
    panel.resize(1920, 1080);
    const auto normal = panel.guardian();
    panel.setDensity(2);
    CHECK(panel.guardian().w > normal.w && panel.fontSize() >= 30);
    panel.setDensity(1);
    CHECK(panel.guardian().w == normal.w);
    panel.resize(390, 844);
    std::string longText;
    for (int i = 0; i < 180; ++i)
        longText += "palabra ";
    p.apply(TutorialView{"first", "", "es", longText, true});
    ui.begin();
    panel.draw(ui);
    CHECK(panel.nextPage() && panel.page() == 1);
    p.apply(TutorialView{"second", "", "es", longText, true});
    panel.resize(740, 360);
    CHECK(panel.pageCount() > 1 && panel.page() == 0);
    p.apply(TutorialView{"intro", "", "es", "Texto", true});
    panel.resize(390, 844);
    auto b = panel.button();
    SDL_Event down{};
    down.type = SDL_EVENT_FINGER_DOWN;
    down.tfinger.fingerID = 11;
    down.tfinger.x = (b.x + 10) / 390;
    down.tfinger.y = (b.y + 10) / 844;
    CHECK(!panel.event(down));
    SDL_Event up = down;
    up.type = SDL_EVENT_FINGER_UP;
    up.tfinger.fingerID = 12;
    CHECK(!panel.event(up));
    up.tfinger.fingerID = 11;
    CHECK(panel.event(up));
    CHECK(!panel.event(up));
    std::cout << "real WildUI and tutorial text checks passed\n";
    return 0;
}
