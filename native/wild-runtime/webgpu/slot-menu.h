#pragma once
#include "../wild-menu.h"
#include <json.hpp>

namespace wild::webgpu {
// The same controls handle focus, hit testing, paging and delete confirmation on both hosts.
struct SlotMenu {
    WildMenu menu;
    std::string result;

    std::string preview;
    void start(bool english) {
        menu = WildMenu{};
        menu.english = english;
        menu.show("biome", "biome0");
        preview.clear();
    }
    bool open(const uint8_t *data, size_t size, bool english, bool failed) {
        const auto rows = nlohmann::json::parse(data, data + size, nullptr, false);
        if (!rows.is_array())
            return false;
        WildMenu next;
        next.english = english;
        next.slotsError = failed;
        try {
            for (const auto &row : rows) {
                WildSlot slot;
                slot.id = row.at("id");
                slot.biome = row.at("biome");
                slot.culture = row.at("culture");
                slot.day = row.at("day");
                slot.hasBalance = row.contains("money");
                if (slot.hasBalance)
                    slot.money = row.at("money");
                if (slot.id.size() != 36 || slot.day < 1 || slot.biome < 0 || slot.biome >= 6 ||
                    slot.culture < 0 || slot.culture >= 5)
                    return false;
                next.slots.push_back(std::move(slot));
            }
        } catch (const nlohmann::json::exception &) {
            return false;
        }
        next.show("continue", failed               ? "retry"
                              : next.slots.empty() ? "import"
                                                   : "load-" + next.slots.front().id);
        menu = std::move(next);
        return true;
    }
    const char *input(unsigned key, float x, float y) {
        SDL_Event e{};
        if (key == 0) {
            e.type = SDL_EVENT_MOUSE_MOTION;
            e.motion.x = x;
            e.motion.y = y;
        } else if (key == 1 || key == 2) {
            e.type = key == 1 ? SDL_EVENT_MOUSE_BUTTON_DOWN : SDL_EVENT_MOUSE_BUTTON_UP;
            e.button.button = SDL_BUTTON_LEFT;
            e.button.x = x;
            e.button.y = y;
        } else if (key == 3) {
            menu.cancelPointer();
            return nullptr;
        } else {
            constexpr SDL_Keycode keys[] = {SDLK_ESCAPE, SDLK_RETURN, SDLK_SPACE, SDLK_TAB,
                                            SDLK_TAB,    SDLK_HOME,   SDLK_END,   SDLK_LEFT,
                                            SDLK_RIGHT,  SDLK_UP,     SDLK_DOWN,  SDLK_V};
            if (key - 4 >= std::size(keys))
                return nullptr;
            e.type = SDL_EVENT_KEY_DOWN;
            e.key.key = keys[key - 4];
            if (key == 8)
                e.key.mod = SDL_KMOD_SHIFT;
        }
        const bool wasBiome = menu.screen == "biome", wasCulture = menu.screen == "culture";
        menu.event(e);
        if (menu.screen == "preview" && (wasBiome || wasCulture)) {
            preview = wasBiome ? "full-biome" + std::to_string(menu.biome)
                               : "full-culture" + std::to_string(menu.culture);
            result = nlohmann::json({{"action", "zoom"}, {"image", preview}}).dump();
            return result.c_str();
        }
        if (menu.screen != "preview")
            preview.clear();
        if (menu.screen == "home" && !menu.compactHome)
            menu.action = "back";
        if (menu.action.empty())
            return nullptr;
        result = nlohmann::json({{"action", menu.action},
                                 {"id", menu.slotId},
                                 {"english", menu.english},
                                 {"sound", menu.musicOn},
                                 {"biome", menu.biome},
                                 {"culture", menu.culture}})
                     .dump();
        menu.action.clear();
        return result.c_str();
    }
};
} // namespace wild::webgpu
