#pragma once
#include "wild-ui.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <limits>
#include <string>
#include <vector>

struct WildMenu {
    bool quit = false, fireflies = true, reduced = false;
    float sun = 1.f, glow = 1.f;
    std::string screen = "home", focus = "new";
    void resize(int w, int h) {
        width = std::max(1, w);
        height = std::max(1, h);
    }
    void cancelPointer() {
        pressed.clear();
        activeFinger = false;
        mouseDown = false;
    }
    void event(const SDL_Event& ev) {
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
            if (k == SDLK_TAB) {
                moveTab((ev.key.mod & SDL_KMOD_SHIFT) ? -1 : 1);
                return;
            }
            if (k == SDLK_RETURN || k == SDLK_RETURN2 || k == SDLK_SPACE) {
                activate(focus, true);
                return;
            }
            if (k == SDLK_LEFT || k == SDLK_RIGHT) {
                if (screen == "options" && (focus == "sun-minus" || focus == "sun-plus" ||
                                            focus == "glow-minus" || focus == "glow-plus")) {
                    adjust(focus.rfind("sun", 0) == 0 ? "sun" : "glow", k == SDLK_RIGHT ? 0.1f : -0.1f);
                    return;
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
                if (!id.empty()) focus = id;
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
    void draw(WildUI& ui, float time) {
        (void)time;
        const auto controls = layout();
        const float w = float(width), h = float(height), cx = w * .5f;
        if (screen == "home") {
            const float lw = std::max(1.f, std::min(w * (w < h ? .68f : .50f), h * .55f));
            ui.sprite("logo", cx - lw * .5f, std::max(8.f, h * .016f), lw, lw * .335f);
            for (const auto& c : controls) {
                if (c.id == "help") {
                    ui.sprite("help", c.x, c.y, c.w, c.h);
                    highlight(ui, c);
                    continue;
                }
                button(ui, c, "door-" + c.id);
            }
            return;
        }
        ui.sprite("white", 0, 0, w, h, 0x0d0809b8);
        const float margin = std::min(16.f, w * .03f), pw = panelWidth(w, margin),
                    ph = panelHeight(h, margin), px = (w - pw) * .5f, py = (h - ph) * .5f;
        ui.sprite("panel", px, py, pw, ph);
        const float scale = std::min(1.f, std::max(.84f, h / 700.f));
        std::string title;
        if (screen == "continue")
            title = "Continuar";
        else if (screen == "biome")
            title = "Elige tu bioma";
        else if (screen == "culture")
            title = "Elige tu cultura";
        else if (screen == "summary")
            title = "Tu elección";
        else if (screen == "options")
            title = "La luz del santuario";
        else if (screen == "library")
            title = "Biblioteca";
        else if (screen == "library-biome")
            title = "Biomas";
        else if (screen == "library-culture")
            title = "Culturas";
        else if (screen == "help")
            title = "Ayuda";
        else if (screen == "exit")
            title = "Salir";
        ui.text(title, cx, py + std::max(ph * .095f, 16.f + 19.f * scale), 38.f * scale, pw * .88f,
                0xfff4d2ff, true);
        if (screen == "continue") {
            line(ui, "Aquí verás tus partidas guardadas.", cx, py + ph * .46f, 22.f * scale, pw * .85f);
        }
        if (screen == "summary") {
            const float iw = std::min(pw * .37f, ph * .65f), ih = iw * .5f, gap = pw * .05f;
            for (int i = 0; i < 2; i++) {
                float x = cx - gap * .5f - iw + i * (iw + gap), y = py + ph * .27f;
                ui.sprite(i ? "culture" + std::to_string(culture) : "biome" + std::to_string(biome), x, y, iw,
                          ih);
                ui.sprite("white", x, y + ih * .69f, iw, ih * .31f, 0x28130ee0);
                ui.text(i ? cultures[culture] : biomes[biome], x + iw * .5f, y + ih * .84f,
                        std::min(20.f * scale, ih * .22f), iw * .9f, 0xfff4d2ff, false);
            }
            line(ui, "El inicio de partida estará disponible en otra fase.", cx, py + ph * .71f, 18.f * scale,
                 pw * .85f);
        }
        if (screen == "help") {
            line(ui, "Tab y flechas para navegar · Enter para elegir", cx, py + ph * .31f, 21.f * scale,
                 pw * .88f);
            line(ui, "Pulsa y suelta en el mismo control", cx, py + ph * .43f, 19.f * scale, pw * .88f);
            line(ui, "Escape vuelve · F2 abre la cámara", cx, py + ph * .55f, 20.f * scale, pw * .88f);
        }
        if (screen == "exit")
            line(ui, "¿Quieres cerrar el juego?", cx, py + ph * .44f, 24.f * scale, pw * .8f);
        if (screen == "library-biome" || screen == "library-culture") {
            const bool b = screen == "library-biome";
            const int n = b ? galleryBiome : galleryCulture;
            line(ui, b ? biomeDesc[n] : cultureDesc[n], cx, py + ph * .73f, 18.f * scale, pw * .86f);
        }
        if (screen == "biome" || screen == "culture")
            line(ui, screen == "biome" ? biomeDesc[biome] : cultureDesc[culture], cx, py + ph * .73f,
                 17.f * scale, pw * .86f);
        if (screen == "options") {
            for (const auto& c : controls) {
                if (c.id == "sun-minus" || c.id == "glow-minus") {
                    const bool isSun = c.id == "sun-minus";
                    const std::string plus = isSun ? "sun-plus" : "glow-plus";
                    for (const auto& right : controls)
                        if (right.id == plus) {
                            const float leftEdge = c.x + c.w, rightEdge = right.x,
                                        available = std::max(0.f, rightEdge - leftEdge - 16.f);
                            line(ui,
                                 std::string(isSun ? "Luz solar" : "Brillo") + "  ·  " +
                                     std::to_string(int(std::round((isSun ? sun : glow) * 100))) + " %",
                                 (leftEdge + rightEdge) * .5f, c.y + c.h * .5f, 20.f * scale, available);
                            break;
                        }
                }
            }
        }
        for (const auto& c : controls) {
            if (c.kind == 1) {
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
                button(ui, c, c.id == "confirm" || c.id == "next" ? "primary" : "button");
        }
    }

  private:
    float panelWidth(float w, float margin) const {
        float maxWidth = 880.f;
        if (screen == "exit" || screen == "continue" || screen == "library")
            maxWidth = 560.f;
        else if (screen == "help" || screen == "options")
            maxWidth = 620.f;
        return std::max(1.f, std::min(w - margin * 2.f, maxWidth));
    }
    float panelHeight(float h, float margin) const {
        float maxHeight = 650.f;
        if (screen == "continue")
            maxHeight = 300.f;
        else if (screen == "exit")
            maxHeight = 270.f;
        else if (screen == "help")
            maxHeight = 360.f;
        else if (screen == "library")
            maxHeight = 390.f;
        else if (screen == "options")
            maxHeight = 430.f;
        return std::max(1.f, std::min(h - margin * 2.f, maxHeight));
    }
    struct Control {
        std::string id, label, sprite;
        float x, y, w, h;
        int kind = 0;
        bool selected = false;
    };
    int width = 1280, height = 800, biome = 0, culture = 0, galleryBiome = 0, galleryCulture = 0;
    std::string pressed;
    bool activeFinger = false, mouseDown = false;
    SDL_FingerID finger = 0;
    SDL_TouchID touch = 0;
    inline static constexpr const char* biomes[] = {"Sabana",   "Gran río",   "Manglares",
                                                    "Volcanes", "Gran cañón", "Desierto"};
    inline static constexpr const char* biomeDesc[] = {"Acacias, hierba dorada y horizontes abiertos.",
                                                       "Un gran cauce entre bosques llenos de vida.",
                                                       "Un laberinto de raíces, islas y aguas tranquilas.",
                                                       "Ríos de lava sobre una tierra de ceniza y roca.",
                                                       "Un río azul entre imponentes paredes rojizas.",
                                                       "Arena ondulada hasta donde alcanza la vista."};
    inline static constexpr const char* cultures[] = {"Mapungubwe", "Saheliana", "Suajili", "Musgum",
                                                      "Etíope"};
    inline static constexpr const char* cultureDesc[] = {
        "Bóvedas rojizas, piedra y motivos geométricos.", "Adobe dorado, torres y patios con sombra.",
        "Muros blancos, balcones de madera y tejados cálidos.",
        "Formas cónicas, tierra cálida y franjas pintadas.",
        "Casas circulares de piedra y cubiertas de paja."};
    static void line(WildUI& u, const std::string& s, float x, float y, float size, float mw) {
        u.text(s, x, y, size, mw, 0xffe1a1ff, false);
    }
    void highlight(WildUI& u, const Control& c) const {
        if (focus == c.id) u.sprite("focus", c.x, c.y, c.w, c.h, pressed == c.id ? 0xffd070ff : 0xffffffff);
    }
    void button(WildUI& u, const Control& c, const std::string& sprite) const {
        u.sprite(sprite, c.x, c.y, c.w, c.h, pressed == c.id ? 0xc0ad8fff : 0xffffffff);
        highlight(u, c);
        const bool door =
            c.id == "continue" || c.id == "new" || c.id == "options" || c.id == "library" || c.id == "exit";
        u.text(c.label, c.x + c.w * (door ? .575f : .5f), c.y + c.h * .5f,
               std::min(std::max(14.f, c.h * .38f), 25.f), c.w * (door ? .615f : .88f), 0xfff4d2ff, false);
    }
    std::vector<Control> layout() const {
        const float w = float(width), h = float(height), cx = w * .5f;
        std::vector<Control> out;
        auto add = [&](std::string id, std::string label, float x, float y, float ww, float hh, int kind = 0,
                       std::string sprite = "", bool selected = false) {
            out.push_back({id, label, sprite, x, y, ww, hh, kind, selected});
        };
        if (screen == "home") {
            struct P {
                const char* id;
                const char* label;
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
            for (const auto& p : pts) {
                float dx = p.x - ex, dy = p.y - ey, dz = p.z - ez, depth = dx * fx + dy * fy + dz * fz;
                float ndcx = (dx * rx + dz * rz) * f / (aspect * depth) - .035f,
                      ndcy = (dx * ux + dy * uy + dz * uz) * f / depth - .115f;
                float x = (ndcx + 1.f) * w * .5f, y = (1.f - ndcy) * h * .5f;
                float sz = std::min(52.f, std::max(36.f, h * .069f)),
                      bw = std::min(sz * 4.05f, w - x + sz * .5f - 10.f);
                add(p.id, p.label, x - sz * .5f, y - sz * .5f, std::max(1.f, bw), sz);
            }
            float s = std::min(44.f, std::min(w, h) * .12f);
            add("help", "?", w - s - 12.f, 12.f, s, s);
            return out;
        }
        const float margin = std::min(16.f, w * .03f), pw = panelWidth(w, margin),
                    ph = panelHeight(h, margin), py = (h - ph) * .5f;
        const bool compact = screen == "exit" || screen == "continue" || screen == "help" ||
                             screen == "library" || screen == "options";
        const float footH = std::min(52.f, compact ? std::max(40.f, ph * .115f) : ph * .115f),
                    footY = py + ph * .93f - footH, gap = std::min(12.f, pw * .025f);
        auto footer = [&](bool next, const char* nextLabel) {
            float total = std::min(pw * .87f, footH * 9.f + gap);
            if (next) {
                float a = (total - gap) * .40f;
                add("back", "Volver", cx - total * .5f, footY, a, footH);
                add("next", nextLabel, cx - total * .5f + a + gap, footY, total - a - gap, footH);
            } else {
                const float single = std::min(total, footH * 4.5f);
                add("back", "Volver", cx - single * .5f, footY, single, footH);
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
                add(id, b ? biomes[i] : cultures[i], ix, iy, iw, ih, 1, id, i == selected);
            }
            footer(!lib, b ? "Continuar" : "Ver selección");
        } else if (screen == "options") {
            const float rh = std::min(52.f, ph * .125f),
                        rw = std::min(pw * .84f, w >= h ? std::max(400.f, rh * 6.f) : rh * 6.f),
                        x = cx - rw * .5f, y = py + ph * .22f, step = std::min(rh + gap, ph * .14f);
            const float bh = std::min(rh, rw * .16f);
            add("sun-minus", "-", x, y, bh, rh);
            add("sun-plus", "+", x + rw - bh, y, bh, rh);
            add("glow-minus", "-", x, y + step, bh, rh);
            add("glow-plus", "+", x + rw - bh, y + step, bh, rh);
            add("fireflies", std::string("Luciérnagas  ·  ") + (fireflies ? "Sí" : "No"), x, y + step * 2, rw,
                rh);
            add("reduced", std::string("Movimiento reducido  ·  ") + (reduced ? "Sí" : "No"), x, y + step * 3,
                rw, rh);
            footer(false, "");
        } else if (screen == "library") {
            const float rh = std::min(58.f, ph * .14f), rw = std::min(pw * .8f, rh * 4.5f);
            add("gallery-biomes", "Biomas", cx - rw * .5f, py + ph * .32f, rw, rh);
            add("gallery-cultures", "Culturas", cx - rw * .5f, py + ph * .50f, rw, rh);
            footer(false, "");
        } else if (screen == "summary") {
            const float total = std::min(pw * .84f, footH * 9.f + gap), half = (total - gap) * .5f;
            add("back", "Volver", cx - total * .5f, footY, half, footH);
            add("home", "Inicio", cx + gap * .5f, footY, half, footH);
        } else if (screen == "exit") {
            const float total = std::min(pw * .84f, footH * 9.f + gap), half = (total - gap) * .5f;
            add("back", "Cancelar", cx - total * .5f, footY, half, footH);
            add("confirm", "Salir", cx + gap * .5f, footY, half, footH);
        } else
            footer(false, "");
        return out;
    }
    std::string hit(float x, float y) const {
        const auto v = layout();
        for (auto it = v.rbegin(); it != v.rend(); ++it)
            if (x >= it->x && x < it->x + it->w && y >= it->y && y < it->y + it->h) return it->id;
        return {};
    }
    void pointerDown(float x, float y) {
        pressed = hit(x, y);
        if (!pressed.empty()) focus = pressed;
    }
    void pointerUp(float x, float y) {
        const auto id = hit(x, y), old = pressed;
        pressed.clear();
        if (!id.empty() && id == old) activate(id);
    }
    void go(const std::string& s, const std::string& f) {
        screen = s;
        focus = f;
        cancelPointer();
    }
    void back() {
        if (screen == "home")
            go("exit", "back");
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
    void adjust(const std::string& id, float d) {
        float& v = id == "sun" ? sun : glow;
        v = std::max(.5f, std::min(1.5f, v + d));
    }
    void activate(const std::string& id, bool keyboard = false) {
        if (id == "back") {
            back();
            return;
        }
        if (screen == "summary" && id == "home") {
            go("home", "new");
            return;
        }
        if (screen == "home") {
            if (id == "new")
                go("biome", "biome" + std::to_string(biome));
            else if (id == "continue")
                go("continue", "back");
            else if (id == "options")
                go("options", "sun-minus");
            else if (id == "library")
                go("library", "gallery-biomes");
            else if (id == "exit")
                go("exit", "back");
            else if (id == "help")
                go("help", "back");
            return;
        }
        if (screen == "exit") {
            if (id == "confirm") quit = true;
            return;
        }
        if (screen == "options") {
            if (id == "sun-minus" || id == "sun-plus" || id == "glow-minus" || id == "glow-plus")
                adjust(id.rfind("sun", 0) == 0 ? "sun" : "glow",
                       id.find("minus") != std::string::npos ? -.1f : .1f);
            else if (id == "fireflies")
                fireflies = !fireflies;
            else if (id == "reduced")
                reduced = !reduced;
            return;
        }
        if (screen == "library") {
            if (id == "gallery-biomes")
                go("library-biome", "biome" + std::to_string(galleryBiome));
            else if (id == "gallery-cultures")
                go("library-culture", "culture" + std::to_string(galleryCulture));
            return;
        }
        if (id == "next") {
            if (screen == "biome")
                go("culture", "culture" + std::to_string(culture));
            else if (screen == "culture")
                go("summary", "back");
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
                    go("summary", "back");
            }
        }
    }
    void moveTab(int d) {
        const auto v = layout();
        if (v.empty()) return;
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
        if (v.empty()) return;
        const Control* from = nullptr;
        for (const auto& c : v)
            if (c.id == focus) from = &c;
        if (!from) {
            focus = v.front().id;
            return;
        }
        float best = std::numeric_limits<float>::max();
        const Control* target = nullptr;
        const float ax = from->x + from->w * .5f, ay = from->y + from->h * .5f;
        for (const auto& c : v) {
            if (c.id == focus) continue;
            const float x = c.x + c.w * .5f - ax, y = c.y + c.h * .5f - ay, along = x * dx + y * dy,
                        cross = std::abs(x * dy - y * dx);
            if (along <= 0) continue;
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
