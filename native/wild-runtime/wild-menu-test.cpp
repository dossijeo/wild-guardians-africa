#include "wild-menu.h"
struct MenuInspection {
    using Control = WildMenu::Control;
    static auto layout(const WildMenu &menu) {
        auto items = menu.layout();
        for (auto &c : items) {
            c.x *= menu.space.scale;
            c.y *= menu.space.scale;
            c.w *= menu.space.scale;
            c.h *= menu.space.scale;
        }
        return items;
    }
    static int selection(const WildMenu &menu, bool biome) {
        return biome ? menu.galleryBiome : menu.galleryCulture;
    }
    static auto description(const WildMenu &menu, bool biome, int i) { return menu.description(biome, i); }
};
#include <cstdio>
#include <utility>

static int failures = 0;
static void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "FAIL: %s\n", message);
        ++failures;
    }
}
static void key(WildMenu &menu, SDL_Keycode code, SDL_Keymod mod = SDL_KMOD_NONE) {
    SDL_Event event{};
    event.type = SDL_EVENT_KEY_DOWN;
    event.key.key = code;
    event.key.mod = mod;
    menu.event(event);
}
static void mouse(WildMenu &menu, SDL_EventType type, float x, float y) {
    SDL_Event event{};
    event.type = type;
    event.button.button = SDL_BUTTON_LEFT;
    event.button.x = x;
    event.button.y = y;
    menu.event(event);
}
static void finger(WildMenu &menu, SDL_EventType type, float x, float y) {
    SDL_Event event{};
    event.type = type;
    event.tfinger.touchID = 7;
    event.tfinger.fingerID = 3;
    event.tfinger.x = x;
    event.tfinger.y = y;
    menu.event(event);
}
static MenuInspection::Control control(const WildMenu &menu, const std::string &id) {
    for (const auto &item : MenuInspection::layout(menu))
        if (item.id == id)
            return item;
    check(false, ("missing control " + id).c_str());
    return {};
}
static void click(WildMenu &menu, const std::string &id) {
    const auto item = control(menu, id);
    const float x = item.x + item.w * .5f, y = item.y + item.h * .5f;
    mouse(menu, SDL_EVENT_MOUSE_BUTTON_DOWN, x, y);
    mouse(menu, SDL_EVENT_MOUSE_BUTTON_UP, x, y);
}
static void touch(WildMenu &menu, const std::string &id, int w, int h) {
    const auto item = control(menu, id);
    const float x = (item.x + item.w * .5f) / w, y = (item.y + item.h * .5f) / h;
    finger(menu, SDL_EVENT_FINGER_DOWN, x, y);
    finger(menu, SDL_EVENT_FINGER_UP, x, y);
}

static void originalInteractions() {
    WildMenu menu;
    menu.resize(1280, 800);
    check(menu.focus == "new", "initial focus");
    key(menu, SDLK_DOWN);
    check(menu.focus == "options", "down to options");
    key(menu, SDLK_RETURN);
    check(menu.screen == "options", "enter options");
    menu.focus = "light";
    key(menu, SDLK_RETURN);
    check(menu.screen == "light", "enter sanctuary lighting");
    const float initial = menu.sun;
    key(menu, SDLK_RIGHT);
    check(menu.sun > initial, "right increases sun");
    const float increased = menu.sun;
    click(menu, "sun-minus");
    check(menu.sun < increased, "pointer minus reduces sun");
    click(menu, "sun-plus");
    check(menu.sun > initial, "pointer plus increases sun");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "options" && menu.focus == "light", "lighting returns to options");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "home" && menu.focus == "options", "options returns home");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "exit" && !menu.quit, "escape asks before exit");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "home" && !menu.quit, "exit cancellation");
    mouse(menu, SDL_EVENT_MOUSE_BUTTON_DOWN, 1246, 34);
    mouse(menu, SDL_EVENT_MOUSE_BUTTON_UP, 100, 700);
    check(menu.screen == "home", "drag outside does not activate");
    finger(menu, SDL_EVENT_FINGER_DOWN, 1246.f / 1280.f, 34.f / 800.f);
    finger(menu, SDL_EVENT_FINGER_UP, 1246.f / 1280.f, 34.f / 800.f);
    check(menu.screen == "help", "landscape normalized touch opens help");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "home", "return from help");
    key(menu, SDLK_ESCAPE);
    key(menu, SDLK_TAB);
    key(menu, SDLK_RETURN);
    check(menu.quit, "exit confirmation");

    WildMenu portrait;
    portrait.resize(390, 844);
    finger(portrait, SDL_EVENT_FINGER_DOWN, 356.f / 390.f, 34.f / 844.f);
    SDL_Event lost{};
    lost.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    portrait.event(lost);
    finger(portrait, SDL_EVENT_FINGER_UP, 356.f / 390.f, 34.f / 844.f);
    check(portrait.screen == "home", "focus loss cancels touch");
    touch(portrait, "help", 390, 844);
    check(portrait.screen == "help", "portrait touch opens help");
    key(portrait, SDLK_ESCAPE);
    key(portrait, SDLK_RETURN);
    check(portrait.screen == "help", "return activates focused help");
    key(portrait, SDLK_ESCAPE);
    portrait.focus = "new";
    key(portrait, SDLK_RETURN);
    check(portrait.screen == "biome", "new opens biome");
    touch(portrait, "biome1", 390, 844);
    check(portrait.screen == "biome" && portrait.focus == "biome1", "tap only selects biome");
    key(portrait, SDLK_LEFT);
    check(portrait.focus == "biome0" && portrait.biome == 0, "left selects biome");
    key(portrait, SDLK_RIGHT);
    check(portrait.focus == "biome1" && portrait.biome == 1, "right selects biome");
    key(portrait, SDLK_RETURN);
    check(portrait.screen == "culture", "Enter advances from biome");
    key(portrait, SDLK_RETURN);
    check(portrait.action == "start", "Enter on culture requests start");
    portrait.action.clear();
    portrait.show("summary", "back");
    key(portrait, SDLK_ESCAPE);
    check(portrait.screen == "culture", "summary returns to culture");

    WildMenu gallery;
    gallery.resize(740, 360);
    gallery.focus = "library";
    key(gallery, SDLK_RETURN);
    gallery.action.clear(); // main consumes the list request.
    gallery.focus = "gallery-biomes";
    key(gallery, SDLK_RETURN);
    key(gallery, SDLK_RIGHT);
    check(gallery.focus == "biome1" && MenuInspection::selection(gallery, true) == 1,
          "gallery biome arrow and selection");
    check(MenuInspection::description(gallery, true, MenuInspection::selection(gallery, true)) ==
              "Un gran cauce entre bosques llenos de vida.",
          "gallery biome description");
    key(gallery, SDLK_ESCAPE);
    gallery.focus = "gallery-cultures";
    key(gallery, SDLK_RETURN);
    check(gallery.screen == "library-culture", "gallery culture screen");
    key(gallery, SDLK_RIGHT);
    check(gallery.focus == "culture1" && MenuInspection::selection(gallery, false) == 1,
          "gallery culture arrow and selection");
    check(MenuInspection::description(gallery, false, MenuInspection::selection(gallery, false)) ==
              "Adobe dorado, torres y patios con sombra.",
          "gallery culture description");
    key(gallery, SDLK_ESCAPE);
    key(gallery, SDLK_ESCAPE);
    gallery.focus = "new";
    key(gallery, SDLK_RETURN);
    check(gallery.focus == "biome0", "gallery leaves biome choice intact");
    key(gallery, SDLK_RETURN);
    check(gallery.focus == "culture0", "gallery leaves culture choice intact");
}

static void menuFlows() {
    WildMenu menu;
    menu.resize(740, 360);
    menu.focus = "continue";
    key(menu, SDLK_RETURN);
    check(menu.screen == "continue" && menu.action == "retry", "open saves requests list");
    menu.action.clear();
    check(menu.focus == "import", "empty list defaults to import");
    menu.slotsError = true;
    menu.show("continue", menu.continueFocus());
    check(menu.focus == "retry", "no readable slot defaults to retry");
    menu.slotsError = false;
    menu.show("continue", menu.continueFocus());
    key(menu, SDLK_RETURN);
    check(menu.action == "import", "import with empty list");
    menu.action.clear();
    menu.slots = {
        {"a", 1, 0, 0, 10}, {"b", 2, 1, 1, 20}, {"c", 3, 2, 2, 30}, {"d", 4, 3, 3, 40}, {"e", 5, 4, 4, 50}};
    menu.show("continue", "load-e");
    key(menu, SDLK_RETURN);
    check(menu.action == "load" && menu.slotId == "e", "show locates page and loads slot");
    menu.action.clear();
    menu.show("continue", "load-a");
    key(menu, SDLK_RETURN);
    check(menu.action == "load" && menu.slotId == "a", "load first page");
    menu.action.clear();
    menu.focus = "page-next";
    key(menu, SDLK_RETURN);
    check(menu.focus == "load-e", "next page focuses fifth slot");
    key(menu, SDLK_RETURN);
    check(menu.action == "load" && menu.slotId == "e", "load second page");
    menu.action.clear();
    menu.focus = "delete-e";
    key(menu, SDLK_RETURN);
    check(menu.screen == "delete", "delete asks confirmation");
    menu.focus = "erase";
    key(menu, SDLK_RETURN);
    check(menu.action.empty(), "delete guarded for 400 ms");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "continue", "delete cancel");
    menu.focus = "delete-e";
    key(menu, SDLK_RETURN);
    menu.focus = "erase";
    SDL_Delay(425);
    key(menu, SDLK_RETURN);
    check(menu.action == "erase" && menu.slotId == "e" && menu.screen == "continue", "delete after guard");
    menu.action.clear();
    menu.slotsError = true;
    menu.show("home", "continue");
    key(menu, SDLK_RETURN);
    check(menu.action == "retry" && menu.focus == "load-a", "refresh keeps most recent readable slot");
    menu.action.clear();
    menu.show("continue", menu.continueFocus());
    key(menu, SDLK_RETURN);
    check(menu.slotsError && menu.action == "load" && menu.slotId == "a", "partial read loads first valid slot");
    menu.action.clear();
    menu.show("continue", "load-e");
    key(menu, SDLK_RETURN);
    check(menu.action == "load" && menu.slotId == "e", "valid slot usable on partial read error");
    menu.action.clear();
    menu.show("continue", "retry");
    key(menu, SDLK_RETURN);
    check(menu.action == "retry" && !menu.slotsError, "retry on continue");
    menu.action.clear();
    menu.slotsError = true;
    menu.show("library", "retry");
    key(menu, SDLK_RETURN);
    check(menu.action == "retry", "retry on library");
    menu.action.clear();
    for (const char *id : {"crops", "walls", "destruction", "ga", "banga", "bangaAuthors"}) {
        const std::string option = id;
        const bool credit = option == "ga" || option == "banga" || option == "bangaAuthors";
        menu.show("library", credit ? "credits" : id);
        if (credit) {
            key(menu, SDLK_RETURN);
            check(menu.screen == "credits", "credits open from library");
            menu.focus = id;
        }
        key(menu, SDLK_RETURN);
        check(menu.action == id, "library destination");
        menu.action.clear();
    }
    menu.show("library", "cinema");
    key(menu, SDLK_RETURN);
    check(menu.screen == "cinema", "cinema opens");
    menu.focus = "act-1";
    key(menu, SDLK_RETURN);
    check(menu.action.empty(), "locked act cannot start");
    menu.unlocked = 6;
    key(menu, SDLK_RETURN);
    check(menu.action == "act-1", "unlocked act starts");
    menu.action.clear();
    menu.focus = "page";
    key(menu, SDLK_RETURN);
    check(menu.focus == "act-6", "cinema next page");
    key(menu, SDLK_RETURN);
    check(menu.action == "act-6", "sixth act starts");
    menu.action.clear();
    menu.show("options", "language");
    key(menu, SDLK_RETURN);
    check(menu.english, "language toggles");
    check(menu.biomeName(4) == "Grand Canyon" && menu.cultureName(4) == "Ethiopian", "localized names");
    menu.focus = "sfx-minus";
    const float sfx = menu.sfx;
    key(menu, SDLK_LEFT);
    check(menu.sfx < sfx, "decrease sound volume");
    menu.focus = "light";
    key(menu, SDLK_RETURN);
    menu.focus = "sun-minus";
    const float sun = menu.sun;
    key(menu, SDLK_LEFT);
    check(menu.sun < sun, "decrease sunlight");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "options" && menu.focus == "light", "light back to options");
    menu.focus = "micro";
    key(menu, SDLK_RETURN);
    check(menu.screen == "micro" && menu.focus == "fieldRate" && menu.fieldRate == 2 && !menu.fieldHold,
          "field events default to adaptive frequency and gestures");
    for (const int rate : {3, 0, 1, 2}) {
        key(menu, SDLK_RETURN);
        check(menu.fieldRate == rate, "field frequency cycles through off and back to adaptive");
    }
    key(menu, SDLK_DOWN);
    key(menu, SDLK_RETURN);
    check(menu.fieldHold && menu.fieldRate == 2, "hold control independent of frequency");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "options" && menu.focus == "micro", "field events back to options");
    menu.show("biome", "biome0");
    key(menu, SDLK_V);
    check(menu.screen == "preview", "V opens preview");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "biome", "preview back");
    key(menu, SDLK_RETURN);
    key(menu, SDLK_RETURN);
    check(menu.action == "start", "selector requests start");
    menu.focus = "random";
    key(menu, SDLK_RETURN);
    check(menu.action == "random", "random terrain remains available");
    menu.action.clear();
    menu.show("credits", "ga");
    menu.showError("error");
    check(menu.screen == "error", "error page");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "credits" && menu.focus == "ga", "error restores context");
    key(menu, SDLK_ESCAPE);
    check(menu.screen == "library" && menu.focus == "credits", "return to library");
    key(menu, SDLK_HOME);
    check(menu.focus == "crops", "Home focuses first control");
    key(menu, SDLK_END);
    check(menu.focus == "back", "End focuses last control");
    key(menu, SDLK_TAB, SDL_KMOD_SHIFT);
    check(menu.focus != "back", "Shift Tab moves backward");
}

static void geometry() {
    const std::pair<int, int> sizes[] = {{1280, 800}, {740, 360}, {390, 844}, {2424, 1080},
                                         {1920, 1080}, {3840, 2160}, {1024, 768}};
    const char *pages[] = {"home", "continue", "delete",  "options", "light", "library", "credits", "cinema",
                           "preview",  "summary", "error",   "help",  "exit",    "biome",   "culture", "micro"};
    for (const auto size : sizes) {
        for (bool english : {false, true}) {
            for (bool partialError : {false, true}) {
                for (const char *page : pages) {
                    WildMenu menu;
                    menu.resize(size.first, size.second);
                    menu.english = english;
                    menu.unlocked = 10;
                    menu.slots = {{"a", 1, 0, 0, 10},
                                  {"b", 2, 1, 1, 20},
                                  {"c", 3, 2, 2, 30},
                                  {"d", 4, 3, 3, 40},
                                  {"e", 5, 4, 4, 50}};
                    menu.slotId = "a";
                    menu.slotsError = partialError;
                    menu.show(page, "back");
                    const auto items = MenuInspection::layout(menu);
                    for (size_t i = 0; i < items.size(); ++i) {
                        const auto &a = items[i];
                        check(a.x >= 0 && a.y >= 0 && a.x + a.w <= size.first + .1f &&
                                  a.y + a.h <= size.second + .1f,
                              "control inside viewport");
                        if (a.id == "preview-art")
                            check(std::abs(a.w * 3.f - a.h * 4.f) < .1f, "full illustration 4:3");
                        else if (a.kind == 1)
                            check(std::abs(a.w - 2 * a.h) < .1f, "card aspect 2:1");
                        for (size_t j = i + 1; j < items.size(); ++j) {
                            const auto &b = items[j];
                            const bool overlap = a.x < b.x + b.w - .1f && b.x < a.x + a.w - .1f &&
                                                 a.y < b.y + b.h - .1f && b.y < a.y + a.h - .1f;
                            if (overlap) {
                                std::fprintf(stderr, "FAIL: overlap %s/%s on %s at %dx%d\n", a.id.c_str(),
                                             b.id.c_str(), page, size.first, size.second);
                                ++failures;
                            }
                        }
                    }
                    if (std::string(page) == "cinema") {
                        int acts = 0;
                        for (const auto &item : items) {
                            if (item.id.rfind("act-", 0) != 0)
                                continue;
                            ++acts;
                            check(item.kind == 4 && item.sprite == "act" + item.id.substr(4),
                                  "chapter thumbnail binding");
                        }
                        check(acts == 5, "five chapter rows");
                    }
                }
            }
        }
    }
}

static void sharedButtons() {
    for (auto [w, h] : {std::pair{1280, 720}, {1920, 1080}, {2424, 1080}, {3840, 2160}}) {
        for (bool compact : {false, true}) {
            WildMenu menu;
            menu.compactHome = compact;
            menu.resize(w, h);
            const auto start = control(menu, "new");
            const auto resume = control(menu, "continue");
            check(std::abs(start.h / h - .109f) < .001f, "shared button proportion");
            check(std::abs(resume.y - start.y) >= start.h, "home targets separate");
            touch(menu, "new", w, h);
            check(compact ? menu.action == "new" : menu.screen == "biome", "new game responds at physical center");
            menu.show("culture", "culture0");
            click(menu, "next");
            check(menu.action == "start", "culture confirmation responds at physical center");
        }
    }
}

static void landscapeLibraryAndSaves() {
    for (auto dimensions : {std::pair{960, 540}, {1280, 720}, {2424, 1080}}) {
        const int w = dimensions.first, h = dimensions.second;
        for (bool english : {false, true}) {
            WildMenu menu;
            menu.english = english;
            menu.resize(w, h);
            auto select = [&](const char *id) {
                menu.action.clear();
                touch(menu, id, w, h);
            };
            select("library");
            check(menu.screen == "library" && menu.action == "retry", "refresh library on tap");
            for (const char *id : {"crops", "walls", "destruction"}) {
                select(id);
                check(menu.action == id, "tap laboratory");
            }
            select("credits");
            check(menu.screen == "credits", "tap credits");
            for (const char *id : {"ga", "banga", "bangaAuthors"}) {
                select(id);
                check(menu.action == id, "tap license document");
            }
            select("back");
            select("gallery-biomes");
            check(menu.screen == "library-biome", "tap biome gallery");
            select("back");
            select("gallery-cultures");
            check(menu.screen == "library-culture", "tap culture gallery");
            select("back");
            select("cinema");
            select("act-1");
            check(menu.action.empty(), "tap locked act");
            menu.unlocked = 10;
            select("page");
            select("act-10");
            check(menu.action == "act-10", "tap unlocked act on second page");
            menu.show("home", "new");
            select("continue");
            check(menu.screen == "continue" && menu.action == "retry", "refresh slots on tap");
            select("import");
            check(menu.action == "import", "tap import with no saves");
            menu.slots = {{"test", 51, 2, 1, 180}};
            menu.show("continue", "load-test");
            WildUI ui;
            ui.width = 1024;
            ui.height = 1;
            ui.pixels.resize(4096);
            ui.reservePhotos(ui.pixels.data());
            check(menu.visibleSlot(0) == "test" && menu.visibleSlot(1).empty(), "visible slot IDs");
            ui.bindPhoto(0, "test", true);
            menu.draw(ui, 0);
            check(ui.vertices.size() == 6, "one photo drawn without any other artwork");
            ui.bindPhoto(1, "late", false);
            ui.refreshMissingPhotos();
            check(ui.photoIds[0] == "test" && ui.photoIds[1].empty(), "retry only missing previews");
            ui.bindPhoto(1, "test", true);
            ui.bindPhoto(0, "replacement", false);
            check(ui.entries.at("save-test").x == ui.photoWidth, "moved photo survives row reuse");
            ui.bindPhoto(1, "", false);
            ui.begin();
            menu.draw(ui, 0);
            check(ui.vertices.empty(), "missing photo never shows a previous slot");
            select("load-test");
            check(menu.action == "load" && menu.slotId == "test", "tap saved campaign");
            select("delete-test");
            select("back");
            check(menu.screen == "continue" && menu.action.empty(), "cancel deletion by touch");
            for (const char *id : {"second", "third", "fourth", "fifth"})
                menu.slots.push_back({id, 51, 2, 1, 180});
            menu.show("continue", "load-test");
            select("page-next");
            check(menu.visibleSlot(0) == "fifth" && menu.visibleSlot(1).empty(), "last page preview");
            select("page-prev");
            check(menu.visibleSlot(0) == "test" && menu.visibleSlot(3) == "fourth", "first page previews");
        }
    }
}

static void resolutionOption() {
    WildMenu menu;
    menu.resize(1280, 720);
    menu.show("options", "resolution");
    check(menu.worldMode == 0, "native by default");
    for (bool english : {false,true}) {
        menu.english=english;
        for (auto size : {std::pair{2400,1080}, std::pair{844,390}, std::pair{390,844}}) {
            const auto [w,h]=size;
            menu.resize(w,h);
            for (int i=3;i>=0;--i) {
                touch(menu,"resolution",w,h);
                check(menu.screen=="resolution", "3D resolution list");
                touch(menu,"mode-"+std::to_string(i),w,h);
                check(menu.screen=="options" && menu.worldMode==i &&
                      control(menu,"resolution").label.find(wild::render::resolutionName(i,english))!=std::string::npos,
                      "selected 3D resolution");
            }
        }
    }
    menu.outputSizes={{0,0},{1280,720}};
    menu.resize(1280,720);
    check(menu.fullscreen, "desktop starts fullscreen");
    click(menu,"displayMode");
    check(!menu.fullscreen && menu.action=="output", "switch to windowed");
    menu.action.clear();
    click(menu,"output");
    click(menu,"mode-1");
    check(menu.outputW==1280 && menu.outputH==720 && !menu.worldMode, "independent window size");
    menu.action.clear();
    click(menu,"displayMode");
    check(menu.fullscreen && menu.action=="output", "return to fullscreen");
    menu.action.clear();
    click(menu,"displayMode");
    check(!menu.fullscreen && menu.outputW==1280 && menu.outputH==720 && !menu.worldMode,
          "remember size across fullscreen");
    using namespace wild::render;
    check(worldSize(2424,1080,Wsr).w==1939 && worldSize(2424,1080,Wsr).h==864, "WSR rounding");
    check(worldSize(1920,1080,Linear75).w==1440 && worldSize(1920,1080,Linear50).h==540, "bilinear sizes");
}

int main() {
    resolutionOption();
    landscapeLibraryAndSaves();
    sharedButtons();
    originalInteractions();
    menuFlows();
    geometry();
    if (failures) {
        std::fprintf(stderr, "%d failures\n", failures);
        return 1;
    }
    std::puts("wild-menu input and geometry checks passed");
    return 0;
}
