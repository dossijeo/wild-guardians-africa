#pragma once
#include "resolution.h"
#include "ui-space.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <cmath>
#include <chrono>
#include <cstdint>
#include <limits>
#include <string>
#include <vector>

struct WildSlot {
    std::string id;
    int day = 0, biome = 0, culture = 0, money = 0;
    bool hasBalance = true;
};

struct WildMenu {
    friend struct MenuInspection;
    friend struct WildWebMenu;
    bool browserOptions = false;
    std::string pageTitle() const {
        std::string title;
        if (screen == "continue")
            title = tr("Continuar", "Continue");
        else if (screen == "biome")
            title = tr("Elige tu bioma", "Choose your biome");
        else if (screen == "culture")
            title = tr("Elige tu cultura", "Choose your culture");
        else if (screen == "summary")
            title = tr("Tu elección", "Your selection");
        else if (screen == "resolution")
            title = tr("Resolución 3D", "3D resolution");
        else if (screen == "output")
            title = tr("Tamaño de ventana", "Window size");
        else if (screen == "options")
            title = tr("Opciones", "Options");
        else if (screen == "credits")
            title = tr("Créditos y licencias", "Credits and licenses");
        else if (screen == "library")
            title = tr("Biblioteca", "Library");
        else if (screen == "library-biome")
            title = tr("Biomas", "Biomes");
        else if (screen == "library-culture")
            title = tr("Culturas", "Cultures");
        else if (screen == "help")
            title = tr("Ayuda", "Help");
        else if (screen == "exit")
            title = tr("Salir", "Exit");
        if (screen == "micro")
            title = tr("Microeventos", "Field events");
        else if (screen == "light")
            title = tr("Luz del santuario", "Sanctuary lighting");
        else if (screen == "preview")
            title = previewScreen == "biome" ? biomeName(biome) : cultureName(culture);
        else if (screen == "delete")
            title = tr("Eliminar partida", "Delete save");
        else if (screen == "cinema")
            title = tr("Cinemáticas", "Cinematics");
        else if (screen == "error")
            title = tr("Error", "Error");
        else if (screen == "busy")
            title = tr("Preparando", "Preparing");
        return title;
    }
    int fieldRate = 2;
    bool fieldHold = false;
    int worldMode = wild::render::Native;
    int outputW = 0, outputH = 0;
    bool fullscreen = true;
    std::vector<std::pair<int,int>> outputSizes;
    std::string sizeLabel(int w, int h) const {
        if (!w) return tr("Automático", "Auto");
        return std::to_string(w) + " x " + std::to_string(h);
    }
    bool quit = false, fireflies = true, reduced = false;
    float sun = 1.f, glow = 1.f;
    bool english = false, musicOn = true, compactHome = false;
    float music = .55f, sfx = 1.f, firePower = 1.15f;
    int quality = 2, resolution = 0, menuQuality = 1, biome = 0, culture = 0;
    std::string screen = "home", focus = "new", action, slotId, message;
    std::vector<WildSlot> slots;
    bool slotsError = false;
    int unlocked = 0;
    // A partial list still has playable rows. Keep retry reachable without
    // stealing the default action from the most recent readable save.
    std::string continueFocus() const {
        if (!slots.empty()) return "load-" + slots.front().id;
        return slotsError ? "retry" : "import";
    }
    void show(const std::string &page, const std::string &focusId) {
        screen = page;
        focus = focusId;
        cancelPointer();
        if (page == "continue") {
            slotPage = std::clamp(slotPage, 0, std::max(0, (int(slots.size()) - 1) / 4));
            if (slotsError && slots.empty())
                focus = "retry";
            else if (focus.rfind("load-", 0) == 0 || focus.rfind("delete-", 0) == 0) {
                const size_t split = focus.find('-');
                const std::string requested = focus.substr(split + 1);
                bool found = false;
                for (size_t i = 0; i < slots.size(); ++i)
                    if (slots[i].id == requested) {
                        slotPage = int(i) / 4;
                        found = true;
                        break;
                    }
                if (!found)
                    focus = "back";
            }
        }
    }
    void showError(const std::string &msg) {
        if (screen != "error") {
            errorScreen = screen;
            errorFocus = focus;
        }
        message = msg;
        show("error", "back");
    }
    void resize(int w, int h) {
        space.resize(w, h, true);
        width = std::max(1, space.width);
        height = std::max(1, space.height);
    }
    bool controlCenter(const char *id, float &x, float &y) const {
        for (const auto &c : layout()) {
            if (c.id == id && c.enabled) {
                x = (c.x + c.w * .5f) / width;
                y = (c.y + c.h * .5f) / height;
                return true;
            }
        }
        return false;
    }
    void cancelPointer() {
        pressed.clear();
        activeFinger = false;
        mouseDown = false;
    }
    void event(const SDL_Event &raw) {
        const SDL_Event ev = space.input(raw);
        if (ev.type == SDL_EVENT_WINDOW_FOCUS_LOST || ev.type == SDL_EVENT_FINGER_CANCELED) {
            cancelPointer();
            return;
        }
        if (ev.type == SDL_EVENT_KEY_DOWN) {
            if (ev.key.repeat && (ev.key.key == SDLK_RETURN || ev.key.key == SDLK_RETURN2 ||
                                  ev.key.key == SDLK_SPACE || ev.key.key == SDLK_ESCAPE))
                return;
            const auto k = ev.key.key;
            if (k == SDLK_ESCAPE) {
                back();
                return;
            }
            if ((k == SDLK_V) && !ev.key.repeat && (screen == "biome" || screen == "culture")) {
                previewScreen = screen;
                go("preview", "back");
                return;
            }
            if (k == SDLK_HOME || k == SDLK_END) {
                moveEdge(k == SDLK_END);
                return;
            }
            if (k == SDLK_TAB) {
                moveTab((ev.key.mod & SDL_KMOD_SHIFT) ? -1 : 1);
                return;
            }
            if (k == SDLK_RETURN || k == SDLK_RETURN2 || k == SDLK_SPACE) {
                activate(focus, true);
                return;
            }
            if (k == SDLK_LEFT || k == SDLK_RIGHT) {
                if (screen == "options" || screen == "light" || screen == "micro") {
                    for (const std::string id : {"sun", "glow", "firePower", "sfx", "music"})
                        if (focus == id + "-minus" || focus == id + "-plus") {
                            adjust(id, k == SDLK_RIGHT ? .05f : -.05f);
                            return;
                        }
                }
                moveDirection(k == SDLK_LEFT ? -1 : 1, 0);
                return;
            }
            if (k == SDLK_UP || k == SDLK_DOWN) {
                moveDirection(0, k == SDLK_UP ? -1 : 1);
                return;
            }
        }
        if (ev.type == SDL_EVENT_MOUSE_MOTION) {
            if (!activeFinger) {
                const auto id = hit(ev.motion.x, ev.motion.y);
                if (!id.empty())
                    focus = id;
            }
            return;
        }
        if (ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN && ev.button.button == SDL_BUTTON_LEFT && !activeFinger) {
            mouseDown = true;
            pointerDown(ev.button.x, ev.button.y);
            return;
        }
        if (ev.type == SDL_EVENT_MOUSE_BUTTON_UP && ev.button.button == SDL_BUTTON_LEFT && mouseDown) {
            mouseDown = false;
            pointerUp(ev.button.x, ev.button.y);
            return;
        }
        if (ev.type == SDL_EVENT_FINGER_DOWN && !activeFinger && !mouseDown) {
            activeFinger = true;
            finger = ev.tfinger.fingerID;
            touch = ev.tfinger.touchID;
            pointerDown(ev.tfinger.x * width, ev.tfinger.y * height);
            return;
        }
        if (ev.type == SDL_EVENT_FINGER_UP && activeFinger && ev.tfinger.fingerID == finger &&
            ev.tfinger.touchID == touch) {
            activeFinger = false;
            pointerUp(ev.tfinger.x * width, ev.tfinger.y * height);
            return;
        }
    }
    const std::string &visibleSlot(size_t row) const {
        static const std::string none;
        const auto i = size_t(slotPage) * 4 + row;
        return screen == "continue" && row < 4 && i < slots.size() ? slots[i].id : none;
    }
    void draw(WildUI &ui, float time) {
        const size_t start = ui.vertices.size();
        drawMenu(ui, time);
        space.apply(ui, start);
    }

  private:
    wild::engine::UiSpace space;
    void drawMenu(WildUI &ui, float time) {
        (void)time;
        const auto controls = layout();
        const float w = float(width), h = float(height), cx = w * .5f;
        if (screen == "home") {
            if (compactHome) {
                const float cover = std::max(w / 4.f, h / 3.f);
                ui.sprite("full-biome0", cx - 2 * cover, (h - 3 * cover) * .5f, 4 * cover, 3 * cover);
                ui.sprite("white", 0, 0, w, h, 0x200f074a);
            }
            const float lw = compactHome ? std::min(w * .85f, h * .80f)
                                         : std::max(1.f, std::min(w * (w < h ? .68f : .50f), h * .55f));
            ui.sprite("logo", cx - lw * .5f, compactHome ? h * .30f - lw / 6 : std::max(8.f, h * .016f),
                      lw, lw * .335f);
            for (const auto &c : controls) {
                if (c.id == "help") {
                    ui.sprite("help", c.x, c.y, c.w, c.h);
                    highlight(ui, c);
                    continue;
                }
                if (c.id == "audio") {
                    ui.sprite(musicOn ? "sound-on" : "sound-off", c.x, c.y, c.w, c.h);
                    highlight(ui, c);
                    continue;
                }
                button(ui, c, c.id == "language" ? "button" : "door-" + c.id);
            }
            return;
        }
        ui.sprite("white", 0, 0, w, h, 0x0d0809b8);
        const float margin = std::min(16.f, w * .03f), pw = panelWidth(w, margin),
                    ph = panelHeight(h, margin), px = (w - pw) * .5f, py = (h - ph) * .5f;
        ui.sprite("panel", px, py, pw, ph);
        const float scale = std::min(1.f, std::max(.84f, h / 700.f));
        const auto title = pageTitle();
        // Leave the zoom hit area and a matching left margin clear on portrait screens.
        const bool selectable = screen == "biome" || screen == "culture";
        const float titleWidth = selectable ? std::max(1.f, std::min(pw * .88f, 780.f) -
                                                               2.f * (std::min(42.f, ph * .12f) + 6.f))
                                            : pw * .88f;
        ui.text(title, cx, py + std::max(ph * .095f, 16.f + 19.f * scale), 38.f * scale, titleWidth,
                0xfff4d2ff, true);
        if (screen == "credits") {
            line(ui, tr("Tipografías del juego", "Game typefaces"), cx, py + ph * .235f, 19.f * scale,
                 pw * .87f);
        }
        if (screen == "continue") {
            if (slots.size() > 4)
                line(ui, std::to_string(slotPage + 1) + " / " + std::to_string((slots.size() + 3) / 4),
                     cx + pw * .345f, py + ph * .10f, 16.f, pw * .17f);
            if (!slotsError && slots.empty())
                line(ui, tr("Todavía no hay partidas guardadas.", "There are no saved games yet."), cx,
                     py + ph * .46f, 20.f * scale, pw * .85f);
        }
        if (screen == "summary") {
            const float iw = std::min(pw * .37f, ph * .65f), ih = iw * .5f, gap = pw * .05f;
            for (int i = 0; i < 2; i++) {
                float x = cx - gap * .5f - iw + i * (iw + gap), y = py + ph * .27f;
                ui.sprite(i ? "culture" + std::to_string(culture) : "biome" + std::to_string(biome), x, y, iw,
                          ih);
                ui.sprite("white", x, y + ih * .69f, iw, ih * .31f, 0x28130ee0);
                ui.text(i ? cultureName(culture) : biomeName(biome), x + iw * .5f, y + ih * .84f,
                        std::min(20.f * scale, ih * .22f), iw * .9f, 0xfff4d2ff, false);
            }
            line(ui, tr("Tu selección está lista.", "Your selection is ready."), cx, py + ph * .71f,
                 18.f * scale, pw * .85f);
        }
        if (screen == "help") {
            line(ui, tr("Tab y flechas navegan · Enter elige", "Tab and arrows navigate · Enter selects"), cx,
                 py + ph * .25f, 19.f * scale, pw * .88f);
            line(ui, tr("Pulsa y suelta en el mismo control", "Press and release on the same control"), cx,
                 py + ph * .37f, 18.f * scale, pw * .88f);
            line(ui, tr("Suelta un archivo JSON para importarlo", "Drop a JSON file to import it"), cx,
                 py + ph * .49f, 18.f * scale, pw * .88f);
            line(ui,
                 tr("Esc vuelve · V amplía · F pantalla completa · F2 cámara",
                    "Esc goes back · V zooms · F fullscreen · F2 camera"),
                 cx, py + ph * .61f, 18.f * scale, pw * .88f);
        }
        if (screen == "delete") {
            for (const auto &slot : slots)
                if (slot.id == slotId) {
                    line(ui,
                         cultureName(slot.culture) + " · " + biomeName(slot.biome) + " · " +
                             tr("Día ", "Day ") + std::to_string(slot.day),
                         cx, py + ph * .34f, 19.f * scale, pw * .82f);
                    break;
                }
            line(ui, tr("Esta acción es irreversible.", "This cannot be undone."), cx, py + ph * .48f,
                 20.f * scale, pw * .82f);
        }
        if (screen == "error")
            line(ui, message, cx, py + ph * .46f, 20.f * scale, pw * .82f);
        if (screen == "busy")
            line(ui, tr("Preparando tu tierra...", "Preparing your land..."), cx, py + ph * .46f,
                 20.f * scale, pw * .82f);
        if (screen == "exit")
            line(ui, tr("¿Quieres cerrar el juego?", "Do you want to exit?"), cx, py + ph * .44f,
                 24.f * scale, pw * .8f);
        if (screen == "library-biome" || screen == "library-culture") {
            const bool b = screen == "library-biome";
            const int n = b ? galleryBiome : galleryCulture;
            line(ui, description(b, n), cx, py + ph * .73f, 18.f * scale, pw * .86f);
        }
        if (screen == "biome" || screen == "culture")
            line(ui, description(screen == "biome", screen == "biome" ? biome : culture), cx, py + ph * .73f,
                 17.f * scale, pw * .86f);
        for (const auto &c : controls) {
            if (c.kind == 5) {
                // Switch to a side thumbnail before a shallow banner clips the main subject.
                const bool side = c.w >= 220.f && c.w > c.h * 2.05f;
                const bool selected = c.id == focus;
                const float artH = side ? c.h - 10 : c.h * .61f;
                const float artW = side ? c.w * .39f : c.w - 10;
                const float tx = c.x + c.w * .5f + (side ? artW * .5f : 0);
                const float tw = (side ? c.w - artW : c.w) - 18;
                ui.sprite("white", c.x + 2, c.y + 2, c.w - 4, c.h - 4, selected ? 0x63401fff : 0x26120aff);
                ui.cover(c.sprite, c.x + 5, c.y + 5, artW, artH, pressed == c.id ? 0xafa68fff : 0xffffffff);
                const bool descVisible = c.h >= 118 || side;
                const float titleH = std::clamp(c.h * .205f, 16.f, 23.f);
                ui.text(c.label, tx,
                        c.y + c.h * (side          ? .35f
                                     : descVisible ? .738f
                                                   : .82f),
                        titleH, tw, 0xfff6d5ff);
                if (descVisible) {
                    const char *desc = c.id == "crops"   ? tr("Siembra y cosecha", "Plant and harvest")
                                       : c.id == "walls" ? tr("Prueba las murallas", "Test the defenses")
                                       : c.id == "destruction" ? tr("Derriba una casa", "Bring down a house")
                                                               : tr("Revive la historia", "Relive the story");
                    line(ui, desc, tx, c.y + c.h * (side ? .68f : .896f), std::clamp(c.h * .1f, 13.f, 16.f),
                         tw);
                }
                ui.sprite("focus", c.x, c.y, c.w, c.h, selected ? 0xffffffff : 0xc99758cc);
                continue;
            }
            if (c.id == "zoom") {
                ui.sprite("zoom", c.x, c.y, c.w, c.h);
                highlight(ui, c);
                continue;
            }
            if (c.id == "preview-art") {
                ui.sprite("full-" + c.sprite, c.x, c.y, c.w, c.h);
                ui.sprite("focus", c.x - 3, c.y - 3, c.w + 6, c.h + 6);
                continue;
            }
            if (c.kind == 3 && c.id == "firePower-label") {
                const auto sep = c.label.find("  ·  ");
                line(ui, c.label.substr(0, sep), c.x + c.w * .5f, c.y + c.h * .31f,
                     std::min(17.f, c.h * .37f), c.w);
                line(ui, c.label.substr(sep + 6), c.x + c.w * .5f, c.y + c.h * .72f,
                     std::min(17.f, c.h * .36f), c.w);
                continue;
            }
            if (c.kind == 3) {
                line(ui, c.label, c.x + c.w * .5f, c.y + c.h * .5f,
                     std::max(14.f, std::min(20.f * scale, c.h * .45f)), c.w);
            } else if (c.kind == 4) {
                ui.sprite("button", c.x, c.y, c.w, c.h, c.enabled ? 0xffffffff : 0x777777aa);
                if (c.enabled) {
                    const float ih = std::max(0.f, std::min(c.h - 4.f, c.w * .14f)), iw = ih * 16.f / 9.f;
                    ui.sprite(c.sprite, c.x + 2.f, c.y + (c.h - ih) * .5f, iw, ih);
                    ui.text(c.label, c.x + iw + (c.w - iw) * .5f, c.y + c.h * .5f,
                            std::max(13.f, std::min(20.f * scale, c.h * .4f)), std::max(1.f, c.w - iw - 10.f),
                            0xfff4d2ff, false);
                } else
                    ui.text(c.label, c.x + c.w * .5f, c.y + c.h * .5f,
                            std::max(13.f, std::min(20.f * scale, c.h * .4f)), c.w * .9f, 0xc0ad8fff, false);
                highlight(ui, c);
            } else if (c.kind == 1) {
                ui.sprite(c.sprite, c.x, c.y, c.w, c.h);
                ui.sprite("white", c.x, c.y + c.h * .67f, c.w, c.h * .33f, 0x28130ee0);
                if (c.selected || focus == c.id) {
                    const uint32_t color = c.selected && focus == c.id ? 0xffffffff
                                           : c.selected                ? 0xb7ff98ff
                                                                       : 0xffd070ff;
                    ui.sprite("focus", c.x, c.y, c.w, c.h, color);
                }
                ui.text(c.label, c.x + c.w * .5f, c.y + c.h * .84f,
                        std::max(14.f, std::min(20.f * scale, c.h * .25f)), c.w * .93f, 0xfff4d2ff, false);
            } else
                button(ui, c, c.id == "confirm" || c.id == "next" || c.id == "start" ? "primary" : "button");
        }
    }

  private:
    float panelWidth(float w, float margin) const {
        float maxWidth = 880.f;
        if (screen == "delete" || screen == "error" || screen == "exit")
            maxWidth = 540.f;
        else if (screen == "continue" || screen == "credits")
            maxWidth = 560.f;
        else if (screen == "library")
            maxWidth = 720.f;
        else if (screen == "help")
            maxWidth = 620.f;
        else if (screen == "options" || screen == "light" || screen == "micro")
            maxWidth = 710.f;
        return std::max(1.f, std::min(w - margin * 2.f, maxWidth));
    }
    float panelHeight(float h, float margin) const {
        float maxHeight = 650.f;
        if (screen == "continue")
            maxHeight =
                slots.empty() ? 300.f : std::min(490.f, 300.f + 45.f * std::min(int(slots.size()), 4));
        else if (screen == "delete" || screen == "error")
            maxHeight = 320.f;
        else if (screen == "exit")
            maxHeight = 270.f;
        else if (screen == "help")
            maxHeight = 360.f;
        else if (screen == "credits")
            maxHeight = 405.f;
        else if (screen == "options" || screen == "light" || screen == "micro")
            maxHeight = width < h ? 630.f : 490.f;
        return std::max(1.f, std::min(h - margin * 2.f, maxHeight));
    }
    struct Control {
        std::string id, label, sprite;
        float x, y, w, h;
        int kind = 0;
        bool selected = false;
        bool enabled = true;
    };
    int width = 1280, height = 800, galleryBiome = 0, galleryCulture = 0;
    int slotPage = 0, actPage = 0;
    std::chrono::steady_clock::time_point eraseAfter{};
    std::string errorScreen = "home", errorFocus = "new", previewScreen = "biome";
    std::string pressed;
    bool activeFinger = false, mouseDown = false;
    SDL_FingerID finger = 0;
    SDL_TouchID touch = 0;
    inline static constexpr const char *biomes[] = {"Sabana",   "Gran río",   "Manglares",
                                                    "Volcanes", "Gran cañón", "Desierto"};
    inline static constexpr const char *biomeDesc[] = {"Acacias, hierba dorada y horizontes abiertos.",
                                                       "Un gran cauce entre bosques llenos de vida.",
                                                       "Un laberinto de raíces, islas y aguas tranquilas.",
                                                       "Ríos de lava sobre una tierra de ceniza y roca.",
                                                       "Un río azul entre imponentes paredes rojizas.",
                                                       "Arena ondulada hasta donde alcanza la vista."};
    inline static constexpr const char *cultures[] = {"Mapungubwe", "Saheliana", "Suajili", "Musgum",
                                                      "Etíope"};
    inline static constexpr const char *cultureDesc[] = {
        "Bóvedas rojizas, piedra y motivos geométricos.", "Adobe dorado, torres y patios con sombra.",
        "Muros blancos, balcones de madera y tejados cálidos.",
        "Formas cónicas, tierra cálida y franjas pintadas.",
        "Casas circulares de piedra y cubiertas de paja."};
    const char *tr(const char *es, const char *en) const { return english ? en : es; }
    int safeBiome(int i) const { return std::clamp(i, 0, 5); }
    int safeCulture(int i) const { return std::clamp(i, 0, 4); }

  public:
    std::string biomeName(int i) const {
        static const char *names[] = {"Savanna",   "Great River",  "Mangroves",
                                      "Volcanoes", "Grand Canyon", "Desert"};
        return english ? names[safeBiome(i)] : biomes[safeBiome(i)];
    }
    std::string cultureName(int i) const {
        static const char *names[] = {"Mapungubwe", "Sahelian", "Swahili", "Musgum", "Ethiopian"};
        return english ? names[safeCulture(i)] : cultures[safeCulture(i)];
    }

  private:
    std::string description(bool b, int i) const {
        static const char *bd[] = {
            "Acacias, golden grass and open horizons.",   "A great river through forests full of life.",
            "A maze of roots, islands and quiet waters.", "Lava rivers over ash and rock.",
            "A blue river between towering red cliffs.",  "Rolling sand as far as the eye can see."};
        static const char *cd[] = {
            "Red vaults, stone and geometric patterns.", "Golden adobe, towers and shaded courtyards.",
            "White walls, wooden balconies and warm roofs.", "Conical forms, warm earth and painted bands.",
            "Circular stone houses and thatched roofs."};
        return b ? (english ? bd[safeBiome(i)] : biomeDesc[safeBiome(i)])
                 : (english ? cd[safeCulture(i)] : cultureDesc[safeCulture(i)]);
    }
    static void line(WildUI &u, const std::string &s, float x, float y, float size, float mw) {
        u.text(s, x, y, size, mw, 0xffe1a1ff, false);
    }
    void highlight(WildUI &u, const Control &c) const {
        if (focus == c.id)
            u.sprite("focus", c.x, c.y, c.w, c.h, pressed == c.id ? 0xffd070ff : 0xffffffff);
    }
    void button(WildUI &u, const Control &c, const std::string &sprite) const {
        u.sprite(sprite, c.x, c.y, c.w, c.h,
                 !c.enabled        ? 0x777777aa
                 : pressed == c.id ? 0xc0ad8fff
                                   : 0xffffffff);
        highlight(u, c);
        if (c.id.rfind("load-", 0) == 0) {
            const auto split = c.label.find('\n');
            const std::string key = "save-" + c.id.substr(5);
            const float inset = std::clamp(c.h * .09f, 3.f, 7.f);
            const float artH = c.h - 2 * inset;
            const float artW = std::min(c.w * .34f, artH * 16.f / 9.f);
            const bool photo = artW >= 42.f && u.entries.count(key);
            if (photo) {
                u.cover(key, c.x + inset, c.y + inset, artW, artH,
                        pressed == c.id ? 0xb9ac94ff : 0xffffffff);
                u.sprite("focus", c.x + inset - 1, c.y + inset - 1, artW + 2, artH + 2, 0xd4a35ca0);
            }
            const float left = photo ? artW + inset * 2 : 0.f;
            const float x = c.x + .5f * (c.w + left), span = c.w - left - 12.f;
            const float size = std::min(19.f, c.h * .34f);
            u.text(c.label.substr(0, split), x, c.y + c.h * .32f, size, span, 0xfff4d2ff, false);
            line(u, c.label.substr(split + 1), x, c.y + c.h * .71f, size * .85f, span);
            return;
        }
        if (c.id.rfind("delete-", 0) == 0) {
            u.text(c.label, c.x + c.w * .5f, c.y + c.h * .5f, std::min(16.f, c.h * .35f),
                   c.w * .85f, 0xffdec4ff, false);
            return;
        }
        const bool door =
            c.id == "continue" || c.id == "new" || c.id == "options" || c.id == "library" || c.id == "exit";
        u.text(c.label, c.x + c.w * (door ? .575f : .5f), c.y + c.h * .5f,
               std::min(std::max(14.f, c.h * .38f), 25.f), c.w * (door ? .615f : .88f), 0xfff4d2ff, false);
    }
    std::vector<Control> layout() const {
        const float w = float(width), h = float(height), cx = w * .5f;
        std::vector<Control> out;
        auto add = [&](std::string id, std::string label, float x, float y, float ww, float hh, int kind = 0,
                       std::string sprite = "", bool selected = false, bool enabled = true) {
            out.push_back({id, label, sprite, x, y, ww, hh, kind, selected, enabled});
        };
        if (screen == "home" && compactHome) {
            const float bh = std::min({72.f, w * .195f, h * .109f}), bw = bh * 4.05f;
            add("new", tr("Juego nuevo", "New game"), cx - bw * .5f, h * .525f, bw, bh);
            add("continue", tr("Continuar", "Continue"), cx - bw * .5f, h * .525f + bh * 1.18f, bw, bh);
            const float s = std::min({48.f, h * .11f, w * .15f});
            add("language", tr("English", "Español"), w - s * 2.45f - 12.f, 12.f, s * 2.45f, s);
            add("audio", tr("Voz", "Voice"), 12.f, 12.f, s, s);
            return out;
        }
        if (screen == "home") {
            struct P {
                const char *id;
                const char *label;
                float x, y, z;
            };
            const P pts[] = {{"continue", "Continuar", .091f, 8.567f, -1.746f},
                             {"new", "Juego nuevo", .14f, 7.02f, 1.09f},
                             {"options", "Opciones", .162f, 4.866f, 1.646f},
                             {"library", "Biblioteca", .154f, 2.996f, 1.176f},
                             {"exit", "Salir", .085f, 1.015f, 1.127f}};
            const float aspect = w / h,
                        dist = 10.f / (2.f * std::tan(16.f * 3.14159265358979323846f / 180.f) *
                                       std::min(.652f, aspect * 1.03f));
            const float ex = dist * .014f, ey = 4.85f + dist * .115f, ez = dist;
            const float len = std::sqrt(ex * ex + (ey - 4.85f) * (ey - 4.85f) + ez * ez), fx = -ex / len,
                        fy = (4.85f - ey) / len, fz = -ez / len;
            const float rl = std::sqrt(fx * fx + fz * fz), rx = -fz / rl, rz = fx / rl, ux = -fy * rz,
                        uy = rz * fx - rx * fz, uz = fy * rx;
            const float f = 1.f / std::tan(16.f * 3.14159265358979323846f / 180.f);
            const bool largeTouchTargets = w >= h;
            int row = 0;
            for (const auto &p : pts) {
                float dx = p.x - ex, dy = p.y - ey, dz = p.z - ez, depth = dx * fx + dy * fy + dz * fz;
                float ndcx = (dx * rx + dz * rz) * f / (aspect * depth) - .035f,
                      ndcy = (dx * ux + dy * uy + dz * uz) * f / depth - .115f;
                float x = (ndcx + 1.f) * w * .5f, y = (1.f - ndcy) * h * .5f;
                // Preserve door alignment while keeping adjacent touch targets disjoint.
                if (largeTouchTargets) y = h * (.29f + .124f * row++);
                float sz = largeTouchTargets ? h * .109f : std::min(52.f, std::max(36.f, h * .069f));
                float bw = std::min(sz * 4.05f, w - x + sz * .5f - 10.f);
                add(p.id,
                    english ? (std::string(p.id) == "continue"  ? "Continue"
                               : std::string(p.id) == "new"     ? "New game"
                               : std::string(p.id) == "options" ? "Options"
                               : std::string(p.id) == "library" ? "Library"
                                                                : "Exit")
                            : p.label,
                    x - sz * .5f, y - sz * .5f, std::max(1.f, bw), sz);
            }
            float s = std::min(44.f, std::min(w, h) * .12f);
            const float edge = w > 2.f * h ? 36.f : 12.f;
            add("help", "?", w - s - edge, 12.f, s, s);
            add("audio", musicOn ? "M+" : "M-", edge, 12.f, s, s);
            return out;
        }
        const float margin = std::min(16.f, w * .03f), pw = panelWidth(w, margin),
                    ph = panelHeight(h, margin), py = (h - ph) * .5f;
        const bool compact = screen == "exit" || screen == "continue" || screen == "help" ||
                             screen == "library" || screen == "options";
        const float footH = std::min(52.f, compact ? std::max(40.f, ph * .106f) : ph * .106f),
                    footY = py + ph * .93f - footH, gap = std::min(12.f, pw * .025f);
        auto footer = [&](bool next, const char *nextLabel) {
            float total = std::min(pw * .87f, footH * 9.f + gap);
            if (next) {
                float a = (total - gap) * .40f;
                add("back", tr("Volver", "Back"), cx - total * .5f, footY, a, footH);
                add("next", nextLabel, cx - total * .5f + a + gap, footY, total - a - gap, footH);
            } else {
                const float single = std::min(total, footH * 4.5f);
                add("back", tr("Volver", "Back"), cx - single * .5f, footY, single, footH);
            }
        };
        if (screen == "biome" || screen == "culture" || screen == "library-biome" ||
            screen == "library-culture") {
            bool b = screen == "biome" || screen == "library-biome",
                 lib = screen == "library-biome" || screen == "library-culture";
            int count = b ? 6 : 5, cols = w < h ? 2 : 3, rows = (count + cols - 1) / cols;
            float gw = std::min(pw * .88f, 780.f), gh = ph * .49f, gx = cx - gw * .5f, gy = py + ph * .20f,
                  cw = (gw - gap * (cols - 1)) / cols, ch = (gh - gap * (rows - 1)) / rows;
            for (int i = 0; i < count; i++) {
                const std::string id = (b ? "biome" : "culture") + std::to_string(i);
                int selected = b ? (lib ? galleryBiome : biome) : (lib ? galleryCulture : culture);
                const int row = i / cols, rowCount = std::min(cols, count - row * cols);
                const float rowOffset = (cols - rowCount) * (cw + gap) * .5f, iw = std::min(cw, ch * 2.f),
                            ih = iw * .5f, ix = gx + rowOffset + (i % cols) * (cw + gap) + (cw - iw) * .5f,
                            iy = gy + row * (ch + gap) + (ch - ih) * .5f;
                add(id, b ? biomeName(i) : cultureName(i), ix, iy, iw, ih, 1, id, i == selected);
            }
            if (screen == "culture") {
                const float total = std::min(pw * .88f, footH * 12.8f + 2 * gap), usable = total - 2 * gap;
                const float start = cx - total * .5f;
                add("back", tr("Volver", "Back"), start, footY, usable * .235f, footH);
                add("random", tr("Terreno al azar", "Random terrain"), start + usable * .235f + gap, footY,
                    usable * .41f, footH);
                add("next", tr("Ver poblado", "Visit village"), start + usable * .645f + 2 * gap, footY,
                    usable * .355f, footH);
            } else
                footer(!lib, tr("Continuar", "Continue"));
            if (!lib) {
                float z = std::min(42.f, ph * .12f);
                add("zoom", tr("Ampliar", "Zoom"), cx + gw * .5f - z, py + ph * .115f - z * .5f, z, z);
            }
        } else if (screen == "resolution" || screen == "output") {
            const bool output = screen == "output";
            const int count = output ? int(outputSizes.size()) : 4;
            const int cols = output && count > 4 ? 2 : 1, rows = std::max(1,(count + cols - 1) / cols);
            const float area = std::min(pw * .9f, output ? 620.f : 420.f);
            const float cw = (area - gap * (cols - 1)) / cols;
            const float rh = (ph * .58f - gap * (rows-1)) / rows;
            for (int i=0; i<count; ++i) {
                std::string text;
                bool selected = i == worldMode;
                if (output) {
                    const auto [ow, oh] = outputSizes[i];
                    selected = outputW == ow && outputH == oh;
                    text = sizeLabel(ow, oh);
                } else text = wild::render::resolutionName(i, english);
                add("mode-" + std::to_string(i), (selected ? "> " : "") + text,
                    cx - area * .5f + (i % cols) * (cw + gap), py + ph * .22f + (i / cols) * (rh + gap),
                    cw, rh, 0, "", selected);
            }
            footer(false, "");
        } else if (screen == "options" || screen == "light" || screen == "micro") {
            const bool light = screen == "light";
            const bool micro = screen == "micro";
            const int count = micro ? 2 : light ? 7 : browserOptions ? 6 : outputSizes.empty() ? 8 : 10, cols = !micro && w >= h ? 2 : 1, rows = (count + cols - 1) / cols;
            const float areaW = std::min(pw * .88f, 580.f), areaH = ph * .58f, x = cx - areaW * .5f,
                        y = py + ph * .22f;
            const float cw = (areaW - gap * (cols - 1)) / cols, rh = (areaH - gap * (rows - 1)) / rows;
            const char *names[] = {"language", "sfx", "music", "quality", "resolution", "sound", "light", "micro", "displayMode", "output"};
            const char *browser[] = {"language", "voice", "micro", "resolution", "sound", "light"};
            const char *lnames[] = {"sun",     "glow",        "firePower", "fireflies",
                                    "reduced", "menuQuality", "reset"};
            for (int i = 0; i < count; i++) {
                std::string id = micro ? (i ? "fieldHold" : "fieldRate") : light ? lnames[i] : browserOptions ? browser[i] : names[i], label;
                float xx = x + (i % cols) * (cw + gap), yy = y + (i / cols) * (rh + gap);
                auto pct = [](float v) { return std::to_string(int(std::round(v * 100))) + " %"; };
                if (id == "language")
                    label =
                        std::string(tr("Idioma", "Language")) + "  ·  " + (english ? "English" : "Español");
                else if (id == "voice")
                    label = std::string(tr("Sonidos", "Sounds")) + "  ·  " + (sfx > 0 ? tr("Sí","On") : tr("No","Off"));
                else if (id == "sfx")
                    label = std::string(tr("Sonidos", "Sounds")) + "  ·  " + pct(sfx);
                else if (id == "music")
                    label = std::string(tr("Música", "Music")) + "  ·  " + pct(music);
                else if (id == "quality") {
                    const char *es[] = {"Muy baja", "Baja", "Media", "Alta"};
                    const char *en[] = {"Very low", "Low", "Medium", "High"};
                    label = std::string(tr("Calidad del juego", "Game quality")) + "  ·  " +
                            (english ? en[std::clamp(quality, 0, 3)] : es[std::clamp(quality, 0, 3)]);
                } else if (id == "resolution") {
                    label = std::string(tr("Resolución 3D", "3D resolution")) + "  ·  " +
                            wild::render::resolutionName(worldMode, english);
                } else if (id == "displayMode") {
                    label = std::string(tr("Modo", "Mode")) + "  ·  " +
                            (fullscreen ? tr("Pantalla completa", "Fullscreen") : tr("Ventana", "Windowed"));
                } else if (id == "output") {
                    label = std::string(tr("Tamaño de ventana", "Window size")) + "  ·  " + sizeLabel(outputW,outputH);
                } else if (id == "sound")
                    label = std::string(tr("Música del menú", "Menu music")) + "  ·  " +
                            (musicOn ? tr("Sí", "On") : tr("No", "Off"));
                else if (id == "light")
                    label = tr("Luz del santuario", "Sanctuary lighting");
                else if (id == "micro")
                    label = tr("Microeventos", "Field events");
                else if (id == "fieldRate") {
                    const char *es[] = {"Desactivados","Baja","Normal","Alta"};
                    const char *en[] = {"Off","Low","Normal","High"};
                    label = std::string(tr("Frecuencia","Frequency")) + "  ·  " + (english ? en : es)[fieldRate];
                } else if (id == "fieldHold")
                    label = std::string(tr("Controles","Controls")) + "  ·  " +
                        (fieldHold ? tr("Mantener pulsado","Hold") : tr("Gestos","Gestures"));
                else if (id == "sun")
                    label = std::string(tr("Luz solar", "Sunlight")) + "  ·  " + pct(sun);
                else if (id == "glow")
                    label = std::string(tr("Brillo", "Glow")) + "  ·  " + pct(glow);
                else if (id == "firePower")
                    label = std::string(tr("Luz de luciérnagas", "Firefly light")) + "  ·  " + pct(firePower);
                else if (id == "fireflies")
                    label = std::string(tr("Luciérnagas", "Fireflies")) + "  ·  " +
                            (fireflies ? tr("Sí", "On") : tr("No", "Off"));
                else if (id == "reduced")
                    label = std::string(tr("Movimiento reducido", "Reduced motion")) + "  ·  " +
                            (reduced ? tr("Sí", "On") : tr("No", "Off"));
                else if (id == "menuQuality") {
                    const char *es[] = {"Ahorro", "Equilibrada", "Alta"};
                    const char *en[] = {"Economy", "Balanced", "High"};
                    label = std::string(tr("Calidad de imagen", "Image quality")) + "  ·  " +
                            (english ? en[std::clamp(menuQuality, 0, 2)] : es[std::clamp(menuQuality, 0, 2)]);
                } else
                    label = tr("Restablecer", "Reset");
                const bool range =
                    id == "sun" || id == "glow" || id == "firePower" || id == "sfx" || id == "music";
                if (range) {
                    const float bw = std::min({rh, cw * .2f, 48.f});
                    add(id + "-minus", "-", xx, yy, bw, rh);
                    add(id + "-label", label, xx + bw + 8, yy, std::max(1.f, cw - 2 * bw - 16), rh, 3, "",
                        false, false);
                    add(id + "-plus", "+", xx + cw - bw, yy, bw, rh);
                } else
                    add(id, label, xx, yy, cw, rh);
            }
            footer(false, "");
        } else if (screen == "continue") {
            const int pages = std::max(1, (int(slots.size()) + 3) / 4),
                      page = std::clamp(slotPage, 0, pages - 1);
            const int count = std::min(4, std::max(0, int(slots.size()) - page * 4)),
                      rows = std::max(1, count + (slotsError ? 1 : 0));
            const float rw = std::min(pw * .88f, 650.f), x = cx - rw * .5f,
                        rowGap = gap * .35f,
                        rh = std::min(72.f, (ph * .55f - rowGap * (rows - 1)) / rows),
                        y = py + ph * .475f - .5f * (rh * rows + rowGap * (rows - 1));
            if (slotsError)
                add("retry", tr("Error al leer · Reintentar", "Read error · Retry"), x, y, rw, rh);
            for (int i = 0; i < count; ++i) {
                const auto &slot = slots[page * 4 + i];
                const float row = y + (i + (slotsError ? 1 : 0)) * (rh + rowGap);
                add("load-" + slot.id,
                    cultureName(slot.culture) + " · " + biomeName(slot.biome) + "\n" + tr("Día ", "Day ") +
                        std::to_string(slot.day) + (slot.hasBalance ? " · " + std::to_string(slot.money) : ""),
                    x, row, rw * .76f, rh);
                add("delete-" + slot.id, tr("Eliminar", "Delete"), x + rw * .78f, row, rw * .22f, rh);
            }
            if (pages > 1) {
                add("page-prev", "<", cx - pw * .46f, footY, 50, footH);
                add("page-next", ">", cx + pw * .46f - 50, footY, 50, footH);
            }
            const float bottomWidth = std::min(pw * (pages > 1 ? .22f : .30f), footH * 3.f);
            add("back", tr("Volver", "Back"), cx - bottomWidth - gap * .5f, footY, bottomWidth, footH);
            add("import", tr("Importar JSON", "Import JSON"), cx + gap * .5f, footY, bottomWidth, footH);
        } else if (screen == "delete") {
            const float total = std::min(pw * .84f, footH * 9.f + gap), half = (total - gap) * .5f;
            add("back", tr("Cancelar", "Cancel"), cx - total * .5f, footY, half, footH);
            add("erase", tr("Eliminar", "Delete"), cx + gap * .5f, footY, half, footH);
        } else if (screen == "preview") {
            const bool b = previewScreen == "biome";
            const int i = b ? biome : culture;
            const float iw = std::min(pw * .84f, ph * .772f), ih = iw * .75f;
            add("preview-art", b ? biomeName(i) : cultureName(i), cx - iw * .5f, py + ph * .49f - ih * .5f,
                iw, ih, 1, (b ? "biome" : "culture") + std::to_string(i), false, false);
            footer(false, "");
        } else if (screen == "cinema") {
            static const char *es[] = {"La primera promesa",          "La última semilla",
                                       "La hiena de los ojos negros", "Los cinco pueblos",
                                       "La piedra del guardián",      "El nombre perdido",
                                       "La prisión de las sombras",   "La luz que se apaga",
                                       "El jardín de la esperanza",   "La promesa cumplida"};
            static const char *en[] = {"The First Promise",         "The Last Seed",
                                       "The Hyena with Black Eyes", "The Five Peoples",
                                       "The Guardian's Stone",      "The Forgotten Name",
                                       "The Prison of Shadows",     "The Fading Light",
                                       "The Garden of Hope",        "The Promise Fulfilled"};
            const float rw = std::min(pw * .86f, 600.f), x = cx - rw * .5f, y = py + ph * .20f,
                        rh = ph * .10f;
            for (int i = 0; i < 5; i++) {
                int n = actPage * 5 + i + 1;
                bool available = n <= unlocked;
                add("act-" + std::to_string(n),
                    std::to_string(n) + " · " + (english ? en[n - 1] : es[n - 1]) +
                        (available ? ""
                                   : (n == 10 ? tr(" · Gana la campaña", " · Win campaign")
                                              : (std::string(tr(" · Supera noche ", " · Complete night ")) +
                                                 std::to_string(n * 10)))),
                    x, y + i * (rh + gap * .35f), rw, rh, 4, "act" + std::to_string(n), false, available);
            }
            add("page", actPage ? tr("Actos I - V", "Acts I - V") : tr("Actos VI - X", "Acts VI - X"),
                cx + gap * .5f, footY, std::min(pw * .42f, footH * 4.5f), footH);
            add("back", tr("Volver", "Back"), cx - gap * .5f - std::min(pw * .42f, footH * 4.5f), footY,
                std::min(pw * .42f, footH * 4.5f), footH);
        } else if (screen == "library") {
            const char *ids[] = {"crops", "walls", "destruction", "cinema"};
            const char *es[] = {"Cultivos", "Bastión", "Destrucción", "Cinemáticas"};
            const char *en[] = {"Crops", "Bastion", "Destruction", "Cinematics"};
            const float rw = pw * .88f, x = cx - rw * .5f, cw = (rw - gap) * .5f, y = py + ph * .19f;
            const float fh = std::min(footH, ph * .089f), fy = py + ph * .93f - fh;
            const float galleryY = fy - gap - fh;
            const float ch = (galleryY - y - 2 * gap) * .5f;
            for (int i = 0; i < 4; i++)
                add(ids[i], english ? en[i] : es[i], x + (i % 2) * (cw + gap), y + (i / 2) * (ch + gap), cw,
                    ch, 5, "shelf-" + std::string(ids[i]));
            add("gallery-biomes", tr("Galería de biomas", "Biome gallery"), x, galleryY, cw, fh);
            add("gallery-cultures", tr("Galería de culturas", "Culture gallery"), x + cw + gap, galleryY, cw,
                fh);
            const float backW = rw * .25f, retryW = slotsError ? rw * .24f + gap : 0.f;
            const float creditW = std::min(rw - retryW - backW - gap, rw * .53f);
            const float left = cx - (creditW + backW + gap + retryW) * .5f;
            add("credits", tr("Créditos y licencias", "Credits and licenses"), left + backW + gap, fy,
                creditW, fh);
            if (slotsError)
                add("retry", tr("Reintentar", "Retry"), left + backW + creditW + 2 * gap, fy, retryW - gap,
                    fh);
            add("back", tr("Volver", "Back"), left, fy, backW, fh);
        } else if (screen == "credits") {
            const float rw = pw * .81f, x = cx - rw * .5f, ch = ph * .13f;
            add("ga", tr("Licencia de Ga Maamli", "Ga Maamli license"), x, py + ph * .31f, rw, ch);
            add("banga", tr("Licencia de Banga", "Banga license"), x, py + ph * .47f, rw, ch);
            add("bangaAuthors", tr("Autoría de Banga", "Banga credits"), x, py + ph * .63f, rw, ch);
            footer(false, "");
        } else if (screen == "error" || screen == "busy") {
            footer(false, "");
        } else if (screen == "summary") {
            const float total = std::min(pw * .88f, footH * 12.f + gap * 2), part = (total - gap * 2) / 3;
            add("back", tr("Volver", "Back"), cx - total * .5f, footY, part, footH);
            add("home", tr("Inicio", "Home"), cx - total * .5f + part + gap, footY, part, footH);
            add("start", tr("Comenzar", "Start"), cx - total * .5f + 2 * (part + gap), footY, part, footH);
        } else if (screen == "exit") {
            const float total = std::min(pw * .84f, footH * 9.f + gap), half = (total - gap) * .5f;
            add("back", tr("Cancelar", "Cancel"), cx - total * .5f, footY, half, footH);
            add("confirm", tr("Salir", "Exit"), cx + gap * .5f, footY, half, footH);
        } else
            footer(false, "");
        return out;
    }
    std::string hit(float x, float y) const {
        const auto v = layout();
        for (auto it = v.rbegin(); it != v.rend(); ++it)
            if (it->enabled && x >= it->x && x < it->x + it->w && y >= it->y && y < it->y + it->h)
                return it->id;
        return {};
    }
    void pointerDown(float x, float y) {
        pressed = hit(x, y);
        if (!pressed.empty())
            focus = pressed;
    }
    void pointerUp(float x, float y) {
        const auto id = hit(x, y), old = pressed;
        pressed.clear();
        if (!id.empty() && id == old)
            activate(id);
    }
    void go(const std::string &s, const std::string &f) {
        screen = s;
        focus = f;
        cancelPointer();
    }
    void back() {
        if (screen == "home" && compactHome)
            focus = "new";
        else if (screen == "home")
            go("exit", "back");
        else if (screen == "error") {
            const std::string previous = errorScreen, previousFocus = errorFocus;
            message.clear();
            go(previous, previousFocus);
        } else if (screen == "delete")
            go("continue", "delete-" + slotId);
        else if (screen == "preview")
            go(previewScreen, (previewScreen == "biome" ? "biome" + std::to_string(biome)
                                                        : "culture" + std::to_string(culture)));
        else if (screen == "resolution" || screen == "output") {
            const auto prior = screen;
            go("options",prior);
        } else if (screen == "micro")
            go("options","micro");
        else if (screen == "light")
            go("options", "light");
        else if (screen == "credits")
            go("library", "credits");
        else if (screen == "cinema")
            go("library", "cinema");
        else if (screen == "culture")
            go("biome", "biome" + std::to_string(biome));
        else if (screen == "summary")
            go("culture", "culture" + std::to_string(culture));
        else if (screen == "library-biome" || screen == "library-culture")
            go("library", screen == "library-biome" ? "gallery-biomes" : "gallery-cultures");
        else {
            const std::string old = screen;
            go("home", old == "biome" ? "new" : old == "help" ? "help" : old == "exit" ? "exit" : old);
        }
    }
    void adjust(const std::string &id, float d) {
        float *v = nullptr;
        float lo = 0.f, hi = 1.f;
        if (id == "sun") {
            v = &sun;
            lo = .5f;
            hi = 1.5f;
        } else if (id == "glow") {
            v = &glow;
            lo = .5f;
            hi = 1.5f;
        } else if (id == "firePower") {
            v = &firePower;
            lo = .15f;
            hi = 2.5f;
        } else if (id == "sfx")
            v = &sfx;
        else if (id == "music")
            v = &music;
        if (v)
            *v = std::clamp(*v + d, lo, hi);
    }
    void activate(const std::string &id, bool keyboard = false) {
        if (id == "back") {
            back();
            return;
        }
        if (screen == "culture" && id == "random") {
            action = "random";
            return;
        }
        if (screen == "summary" && id == "start") {
            action = "start";
            return;
        }
        if (screen == "summary" && id == "home") {
            go("home", "new");
            return;
        }
        if (screen == "home" && compactHome) {
            if (id == "new" || id == "continue")
                action = id;
            else if (id == "audio" || id == "language") {
                if (id == "audio")
                    musicOn = !musicOn;
                else
                    english = !english;
                action = "preferences";
            }
            return;
        }
        if (screen == "home") {
            if (id == "new")
                go("biome", "biome" + std::to_string(biome));
            else if (id == "continue") {
                slotPage = 0;
                action = "retry";
                go("continue", continueFocus());
            } else if (id == "options")
                go("options", "language");
            else if (id == "library") {
                action = "retry";
                go("library", "crops");
            } else if (id == "exit")
                go("exit", "back");
            else if (id == "help")
                go("help", "back");
            else if (id == "audio")
                musicOn = !musicOn;
            return;
        }
        if (screen == "exit") {
            if (id == "confirm")
                quit = true;
            return;
        }
        if (screen == "continue") {
            if (id == "retry") {
                slotsError = false;
                action = "retry";
                return;
            }
            if (id == "import") {
                action = "import";
                return;
            }
            const int pages = std::max(1, (int(slots.size()) + 3) / 4);
            if (id == "page-prev" || id == "page-next") {
                slotPage = (slotPage + (id == "page-next" ? 1 : pages - 1)) % pages;
                focus = "load-" + slots[slotPage * 4].id;
                return;
            }
            if (id.rfind("load-", 0) == 0) {
                slotId = id.substr(5);
                action = "load";
                return;
            }
            if (id.rfind("delete-", 0) == 0) {
                slotId = id.substr(7);
                eraseAfter = std::chrono::steady_clock::now() + std::chrono::milliseconds(400);
                go("delete", "back");
                return;
            }
            return;
        }
        if (screen == "delete") {
            if (id == "erase" && std::chrono::steady_clock::now() >= eraseAfter) {
                action = "erase";
                go("continue", "back");
            }
            return;
        }
        if (screen == "resolution" || screen == "output") {
            const bool output = screen == "output";
            const int count = output ? int(outputSizes.size()) : 4;
            for (int i=0; i<count; ++i) if (id == "mode-" + std::to_string(i)) {
                if (output) {
                    outputW = outputSizes[i].first;
                    outputH = outputSizes[i].second;
                    action = "output";
                } else worldMode = i;
                back();
                return;
            }
            return;
        }
        if (screen == "options" || screen == "light" || screen == "micro") {
            if (id == "language")
                english = !english;
            else if (id.size() > 6 &&
                     (id.find("-minus") != std::string::npos || id.find("-plus") != std::string::npos)) {
                const auto cut = id.rfind('-');
                adjust(id.substr(0, cut), id.substr(cut) == "-minus" ? -.1f : .1f);
            } else if (browserOptions && id == "voice")
                sfx = sfx > 0 ? 0.f : 1.f;
            else if (id == "quality")
                quality = (quality + 1) % 4;
            else if (id == "resolution")
                go("resolution", "mode-" + std::to_string(worldMode));
            else if (id == "displayMode" && !outputSizes.empty()) {
                fullscreen = !fullscreen;
                action = "output";
            } else if (id == "output" && !outputSizes.empty()) {
                auto i = std::find(outputSizes.begin(), outputSizes.end(), std::make_pair(outputW,outputH));
                go("output","mode-" + std::to_string(i==outputSizes.end()?0:i-outputSizes.begin()));
            }
            else if (id == "sound")
                musicOn = !musicOn;
            else if (id == "light")
                go("light", "sun-minus");
            else if (id == "fireflies")
                fireflies = !fireflies;
            else if (id == "micro")
                go("micro","fieldRate");
            else if (id == "fieldRate")
                fieldRate = (fieldRate + 1) % 4;
            else if (id == "fieldHold")
                fieldHold = !fieldHold;
            else if (id == "reduced")
                reduced = !reduced;
            else if (id == "menuQuality")
                menuQuality = (menuQuality + 1) % 3;
            else if (id == "reset") {
                sun = glow = 1.f;
                firePower = 1.15f;
                fireflies = true;
                reduced = false;
                menuQuality = 1;
            }
            return;
        }
        if (screen == "credits") {
            if (id == "ga" || id == "banga" || id == "bangaAuthors")
                action = id;
            return;
        }
        if (screen == "library") {
            if (id == "credits") {
                go("credits", "ga");
                return;
            }
            if (id == "retry") {
                action = "retry";
                return;
            }
            if (id == "gallery-biomes")
                go("library-biome", "biome" + std::to_string(galleryBiome));
            else if (id == "gallery-cultures")
                go("library-culture", "culture" + std::to_string(galleryCulture));
            else if (id == "cinema") {
                actPage = 0;
                go("cinema", unlocked > 0 ? "act-1" : "page");
            } else if (id == "crops" || id == "walls" || id == "destruction")
                action = id;
            return;
        }
        if (screen == "cinema") {
            if (id == "page") {
                actPage = 1 - actPage;
                focus = (unlocked > actPage * 5 ? "act-" + std::to_string(actPage * 5 + 1) : "page");
            } else if (id.rfind("act-", 0) == 0) {
                for (int n = 1; n <= 10; n++)
                    if (id == "act-" + std::to_string(n) && n <= unlocked) {
                        action = id;
                        break;
                    }
            }
            return;
        }
        if (id == "zoom" && (screen == "biome" || screen == "culture")) {
            previewScreen = screen;
            go("preview", "back");
            return;
        }
        if (id == "next") {
            if (screen == "biome")
                go("culture", "culture" + std::to_string(culture));
            else if (screen == "culture")
                action = "start";
            return;
        }
        const bool b = screen == "biome" || screen == "library-biome",
                   c = screen == "culture" || screen == "library-culture";
        const std::string prefix = b ? "biome" : "culture";
        if ((b || c) && id.size() == prefix.size() + 1 && id.compare(0, prefix.size(), prefix) == 0) {
            int i = id.back() - '0';
            if (i >= 0 && i < (b ? 6 : 5)) {
                if (screen == "biome")
                    biome = i;
                else if (screen == "culture")
                    culture = i;
                else if (b)
                    galleryBiome = i;
                else
                    galleryCulture = i;
                if (keyboard && screen == "biome")
                    go("culture", "culture" + std::to_string(culture));
                else if (keyboard && screen == "culture")
                    action = "start";
            }
        }
    }
    void moveEdge(bool last) {
        auto v = layout();
        v.erase(std::remove_if(v.begin(), v.end(), [](const Control &c) { return !c.enabled; }), v.end());
        if (!v.empty())
            focus = (last ? v.back() : v.front()).id;
        pressed.clear();
    }
    void moveTab(int d) {
        auto v = layout();
        v.erase(std::remove_if(v.begin(), v.end(), [](const Control &c) { return !c.enabled; }), v.end());
        if (v.empty())
            return;
        int i = 0;
        for (int n = 0; n < int(v.size()); n++)
            if (v[n].id == focus) {
                i = n;
                break;
            }
        focus = v[(i + d + int(v.size())) % int(v.size())].id;
        pressed.clear();
    }
    void moveDirection(int dx, int dy) {
        const auto v = layout();
        if (v.empty())
            return;
        const Control *from = nullptr;
        for (const auto &c : v)
            if (c.id == focus)
                from = &c;
        if (!from) {
            focus = v.front().id;
            return;
        }
        float best = std::numeric_limits<float>::max();
        const Control *target = nullptr;
        const float ax = from->x + from->w * .5f, ay = from->y + from->h * .5f;
        for (const auto &c : v) {
            if (!c.enabled || c.id == focus)
                continue;
            const float x = c.x + c.w * .5f - ax, y = c.y + c.h * .5f - ay, along = x * dx + y * dy,
                        cross = std::abs(x * dy - y * dx);
            if (along <= 0)
                continue;
            const float score = along + cross * 2.f;
            if (score < best) {
                best = score;
                target = &c;
            }
        }
        if (target) {
            focus = target->id;
            if (screen == "biome" && focus.rfind("biome", 0) == 0)
                biome = focus.back() - '0';
            else if (screen == "culture" && focus.rfind("culture", 0) == 0)
                culture = focus.back() - '0';
            else if (screen == "library-biome" && focus.rfind("biome", 0) == 0)
                galleryBiome = focus.back() - '0';
            else if (screen == "library-culture" && focus.rfind("culture", 0) == 0)
                galleryCulture = focus.back() - '0';
        }
        pressed.clear();
    }
};
