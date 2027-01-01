#include "../wild-menu.h"
#include <emscripten/emscripten.h>
#include <json.hpp>

// WildMenu owns navigation, enabled actions, localized labels and hit rectangles.
// The web host supplies storage, the 3D backdrop and browser-specific destinations.
struct WildWebMenu {
    WildMenu menu;
    std::string data;
    const char *layout(int w, int h, int index, int unlocked) {
        menu.width = std::max(1, w);
        menu.height = std::max(1, h);
        menu.unlocked = std::clamp(unlocked, 0, 10);
        menu.slotsError = unlocked < 0;
        menu.action.clear();
        menu.quit = false;
        if (index == -2) menu.back();
        if (index >= 0) {
            const auto items = menu.layout();
            if (size_t(index) < items.size() && items[index].enabled) {
                const auto &id = items[index].id;
                if (menu.screen == "home" && (id == "new" || id == "continue"))
                    menu.action = id;
                else menu.activate(id);
            }
        }
        auto rows = nlohmann::json::array();
        for (const auto &c : menu.layout())
            rows.push_back({c.id, c.label, c.x, c.y, c.w, c.h, c.kind, c.selected, c.enabled});
        std::string description;
        if (menu.screen == "library-biome") description = menu.description(true, menu.galleryBiome);
        if (menu.screen == "library-culture") description = menu.description(false, menu.galleryCulture);
        data = nlohmann::json{
            {"screen",menu.screen},{"title",menu.pageTitle()},{"focus",menu.focus},{"description",description},
            {"rows",std::move(rows)},{"action",menu.quit ? "exit" : menu.action},{"english",menu.english},
            {"sound",menu.sfx > 0},{"music",menu.musicOn},{"worldMode",menu.worldMode},
            {"fieldRate",menu.fieldRate},{"fieldHold",menu.fieldHold},
            {"light",{menu.sun,menu.glow,menu.firePower,menu.fireflies,menu.reduced,menu.menuQuality}}
        }.dump();
        return data.c_str();
    }
};
static WildWebMenu host;
extern "C" {
EMSCRIPTEN_KEEPALIVE void wildMenuInit(int english, int sound, int worldMode, int rate, int hold, int music,
    float sun, float glow, float power, int flies, int reduced, int quality) {
    auto &m = host.menu;
    m = WildMenu{};
    m.browserOptions = true;
    m.english = english;
    m.sfx = sound ? 1.f : 0.f;
    m.worldMode = std::clamp(worldMode, 0, 3);
    m.fieldRate = std::clamp(rate, 0, 3);
    m.fieldHold = hold;
    m.musicOn = music;
    m.sun = std::clamp(sun, .5f, 1.5f);
    m.glow = std::clamp(glow, .5f, 1.5f);
    m.firePower = std::clamp(power, .15f, 2.5f);
    m.fireflies = flies;
    m.reduced = reduced;
    m.menuQuality = std::clamp(quality, 0, 2);
}
EMSCRIPTEN_KEEPALIVE const char *wildMenuLayout(int w, int h, int index, int unlocked) {
    return host.layout(w,h,index,unlocked);
}
}
