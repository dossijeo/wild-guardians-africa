#pragma once
#include "wild-ui.h"
#include "world-frame.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

// Cámara e interfaz de exploración: no poseen ni modifican la partida.
struct LiveHud {
    int energy = 0;
    bool available = false, active = false, busy = false, paused = false, hiring = false, center = false,
         raid = false, extra = false;
    int speed = 1;
    int youngWage = 40, olderWage = 30;
    std::string message;
};
class WorldControls {
    struct Point {
        SDL_FingerID id = 0;
        float x = 0, y = 0;
        bool active = false;
    };
    struct Rect {
        float x, y, w, h;
        bool hit(float px, float py) const { return px >= x && py >= y && px < x + w && py < y + h; }
    };
    std::array<Point, 2> touches{};
    int width = 1280, height = 720, mouse = 0, armed = -1, focus = 0;
    float lastX = 0, lastY = 0;
    bool arrows[4] = {}, rotateKeys[2] = {}, english = false, showFocus = false;
    bool reducedMotion = false, traveling = false;
    float travelX = 0, travelZ = 0, travelAge = 0;
    int page = 0, tool = 0, liveArmed = -1, liveFocus = 0;
    float pressX = 0, pressY = 0;
    bool groundGesture = false;
    SDL_FingerID liveFinger = 0;
    bool livePointer = false, liveTouch = false, liveDragged = false;
    bool wasHiring = false;
    std::string feedback;
    const WorldFrame *world = nullptr;
    const Campaign *game = nullptr;
    static constexpr float pi = 3.14159265358979323846f;
    Rect button(int id) const {
        float bw = std::min(130.f, std::max(80.f, width * .29f)), bh = 44.f, gap = 8.f;
        return {width * .5f + (id - 1) * (bw + gap) - bw * .5f, float(height) - bh - 12, bw, bh};
    }
    int hit(float x, float y) const {
        for (int i = 0; i < 3; i++)
            if (button(i).hit(x, y))
                return i;
        return -1;
    }
    void activate(int id) {
        if (id == 0)
            recenter();
        else if (id == 1)
            info = true;
        else if (id == 2)
            back = true;
    }
    void pan(float dx, float dy) {
        if (dx != 0 || dy != 0)
            traveling = false;
        float scale = camera.distance * .0017f, c = std::cos(camera.yaw), s = std::sin(camera.yaw);
        camera.x = std::clamp(camera.x + (-dx * c + dy * s) * scale, homeX - 48, homeX + 48);
        camera.z = std::clamp(camera.z + (dx * s + dy * c) * scale, homeZ - 48, homeZ + 48);
    }
    void orbit(float dx, float dy) {
        camera.yaw -= dx * .006f;
        camera.pitch = std::clamp(camera.pitch - dy * .006f, .101f, 1.5058f);
    }
    void zoom(float delta) {
        camera.distance = std::clamp(camera.distance * std::exp(-delta * .12f), 4.f, 65.f);
    }
    int touchCount() const { return int(touches[0].active) + int(touches[1].active); }
    void touchMove(SDL_FingerID id, float x, float y) {
        int i = -1;
        for (int j = 0; j < 2; j++)
            if (touches[j].active && touches[j].id == id)
                i = j;
        if (i < 0)
            return;
        if (armed >= 0) {
            touches[i].x = x;
            touches[i].y = y;
            return;
        }
        if (touchCount() == 1) {
            pan(x - touches[i].x, y - touches[i].y);
        } else {
            int j = 1 - i;
            float ox = touches[i].x - touches[j].x, oy = touches[i].y - touches[j].y;
            float nx = x - touches[j].x, ny = y - touches[j].y;
            float oldDist = std::hypot(ox, oy), newDist = std::hypot(nx, ny);
            pan((x - touches[i].x) * .5f, (y - touches[i].y) * .5f);
            if (oldDist > 4 && newDist > 4) {
                camera.distance = std::clamp(camera.distance * oldDist / newDist, 4.f, 65.f);
                float da = std::atan2(ny, nx) - std::atan2(oy, ox);
                while (da > pi)
                    da -= 2 * pi;
                while (da < -pi)
                    da += 2 * pi;
                camera.yaw -= da;
            }
        }
        touches[i].x = x;
        touches[i].y = y;
    }

  public:
    WorldCamera camera;
    bool info = false, back = false;
    LiveHud live;
    std::string action;
    float pointX = 0, pointZ = 0;
    int crop = 0;
    std::array<int, 4> crew{};
    bool bloqueaReloj() const { return live.hiring || page != 0; }
    // El host confirma el éxito de la contratación adicional; un rechazo deja
    // el modal y la selección intactos para que la persona pueda corregirla.
    void extraAccepted() {
        if (page == 3 && !live.hiring) {
            page = 0;
            crew = {};
            feedback.clear();
        }
    }
#ifdef WILD_HUD_TEST
    int testHireCost() const { return hireCost(); }
    std::vector<std::array<float, 5>> testControls() const {
        std::vector<std::array<float, 5>> result;
        for (const auto &item : liveItems())
            result.push_back({float(item.id), item.r.x, item.r.y, item.r.w, item.r.h});
        return result;
    }
#endif
    void open(const WorldFrame &frame, const Campaign &campaign, const Preferences &prefs) {
        world = &frame;
        game = &campaign;
        english = prefs.english;
        reducedMotion = prefs.reduced;
        traveling = false;
        homeX = frame.x;
        homeZ = frame.z;
        // The canyon runs along the river. Its village origin is at one end of the
        // two rows, so center the view between the houses until a center is built.
        if (game->biome == 4 && !game->buildings && !frame.items.empty()) {
            float minX = homeX, maxX = homeX, minZ = homeZ, maxZ = homeZ;
            for (const auto &item : frame.items) {
                minX = std::min(minX, item.x);
                maxX = std::max(maxX, item.x);
                minZ = std::min(minZ, item.z);
                maxZ = std::max(maxZ, item.z);
            }
            homeX = (minX + maxX) * .5f;
            homeZ = (minZ + maxZ) * .5f;
        }
        info = back = false;
        live = LiveHud{};
        action.clear();
        page = tool = 0;
        crew = {};
        feedback.clear();
        wasHiring = false;
        focus = 0;
        showFocus = false;
        cancelPointer();
        recenter();
    }
    float portraitScale() const { return std::clamp(float(height) / width, 1.f, 1.55f); }
    void resize(int w, int h) {
        const float previous = portraitScale();
        width = std::max(1, w);
        height = std::max(1, h);
        if (world && previous != portraitScale()) {
            camera.distance = std::clamp(camera.distance * portraitScale() / previous, 4.f, 65.f);
            correctHeight();
        }
    }
    void recenter() {
        traveling = false;
        camera.x = homeX;
        camera.z = homeZ;
        const bool canyon = game && game->biome == 4 && world && !world->items.empty();
        const bool village = game && game->biome == 0 && world && !world->items.empty();
        camera.yaw = canyon ? 1.21f : .5f;
        camera.pitch = canyon ? .64f : village ? .72f : .4107963f;
        camera.distance = std::min(65.f, (canyon ? 52.f : village ? 25.f : 38.f) * portraitScale());
        correctHeight();
    }
    void focusCenter(float x, float z) {
        if (!world || !std::isfinite(x) || !std::isfinite(z) || !std::isfinite(world->heightAt(x, z)))
            return;
        homeX = x;
        homeZ = z;
        travelX = camera.x;
        travelZ = camera.z;
        travelAge = 0;
        traveling = !reducedMotion;
        if (!traveling) {
            camera.x = x;
            camera.z = z;
            correctHeight();
        }
    }
    void cancelPointer() {
        livePointer = false;
        liveArmed = -1;
        liveDragged = false;
        groundGesture = false;
        mouse = 0;
        armed = -1;
        for (auto &p : touches)
            p.active = false;
        for (bool &b : arrows)
            b = false;
        for (bool &b : rotateKeys)
            b = false;
    }
    void event(const SDL_Event &e) {
        if (liveEvent(e))
            return;
        if (e.type == SDL_EVENT_WINDOW_FOCUS_LOST) {
            cancelPointer();
            return;
        }
        if (e.type == SDL_EVENT_KEY_DOWN || e.type == SDL_EVENT_KEY_UP) {
            bool down = e.type == SDL_EVENT_KEY_DOWN;
            SDL_Keycode k = e.key.key;
            if (k == SDLK_LEFT)
                arrows[0] = down;
            else if (k == SDLK_RIGHT)
                arrows[1] = down;
            else if (k == SDLK_UP)
                arrows[2] = down;
            else if (k == SDLK_DOWN)
                arrows[3] = down;
            else if (k == SDLK_Q)
                rotateKeys[0] = down;
            else if (k == SDLK_E)
                rotateKeys[1] = down;
            if (down && !e.key.repeat) {
                if (k == SDLK_ESCAPE)
                    back = true;
                else if (k == SDLK_R)
                    recenter();
                else if (k == SDLK_EQUALS || k == SDLK_PLUS || k == SDLK_KP_PLUS)
                    zoom(1);
                else if (k == SDLK_MINUS || k == SDLK_KP_MINUS)
                    zoom(-1);
                else if (k == SDLK_TAB) {
                    if (showFocus)
                        focus = (focus + ((e.key.mod & SDL_KMOD_SHIFT) ? 2 : 1)) % 3;
                    else {
                        focus = (e.key.mod & SDL_KMOD_SHIFT) ? 2 : 0;
                        showFocus = true;
                    }
                } else if ((k == SDLK_RETURN || k == SDLK_SPACE) && !mouse && touchCount() == 0) {
                    showFocus = true;
                    activate(focus);
                }
            }
            return;
        }
        if (e.type == SDL_EVENT_MOUSE_WHEEL) {
            zoom(e.wheel.y);
            return;
        }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN &&
            (e.button.button == SDL_BUTTON_LEFT || e.button.button == SDL_BUTTON_RIGHT)) {
            if (touchCount() || mouse)
                return;
            mouse = e.button.button;
            lastX = e.button.x;
            lastY = e.button.y;
            armed = mouse == SDL_BUTTON_LEFT ? hit(lastX, lastY) : -1;
            showFocus = false;
            if (armed >= 0)
                focus = armed;
            return;
        }
        if (e.type == SDL_EVENT_MOUSE_MOTION && mouse) {
            float x = e.motion.x, y = e.motion.y;
            if (armed < 0) {
                if (mouse == SDL_BUTTON_LEFT)
                    pan(x - lastX, y - lastY);
                else
                    orbit(x - lastX, y - lastY);
            }
            lastX = x;
            lastY = y;
            return;
        }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_UP && mouse == e.button.button) {
            int action = armed;
            mouse = 0;
            armed = -1;
            if (action >= 0 && button(action).hit(e.button.x, e.button.y))
                activate(action);
            return;
        }
        if (e.type == SDL_EVENT_FINGER_DOWN) {
            if (mouse)
                return;
            for (auto &p : touches)
                if (p.active && p.id == e.tfinger.fingerID)
                    return;
            for (auto &p : touches)
                if (!p.active) {
                    p = {e.tfinger.fingerID, e.tfinger.x * width, e.tfinger.y * height, true};
                    if (touchCount() == 1) {
                        armed = hit(p.x, p.y);
                        showFocus = false;
                        if (armed >= 0)
                            focus = armed;
                    } else
                        armed = -1;
                    break;
                }
            return;
        }
        if (e.type == SDL_EVENT_FINGER_MOTION) {
            touchMove(e.tfinger.fingerID, e.tfinger.x * width, e.tfinger.y * height);
            return;
        }
        if (e.type == SDL_EVENT_FINGER_UP || e.type == SDL_EVENT_FINGER_CANCELED) {
            for (auto &p : touches)
                if (p.active && p.id == e.tfinger.fingerID) {
                    int action = armed;
                    bool cancel = e.type == SDL_EVENT_FINGER_CANCELED;
                    p.active = false;
                    armed = -1;
                    if (!cancel && action >= 0 &&
                        button(action).hit(e.tfinger.x * width, e.tfinger.y * height))
                        activate(action);
                    break;
                }
            return;
        }
    }
    void update(float dt) {
        if (live.hiring != wasHiring) {
            page = 0;
            tool = 0;
            crew = {};
            cancelPointer();
            wasHiring = live.hiring;
        }
        if (!std::isfinite(dt) || dt <= 0)
            return;
        dt = std::min(dt, .1f);
        if (traveling) {
            travelAge = std::min(.6f, travelAge + dt);
            float t = travelAge / .6f, e = t * t * (3 - 2 * t);
            camera.x = travelX + (homeX - travelX) * e;
            camera.z = travelZ + (homeZ - travelZ) * e;
            if (travelAge >= .6f)
                traveling = false;
        }
        float step = dt * camera.distance * .55f;
        pan((arrows[0] - arrows[1]) * step / .0017f / camera.distance,
            (arrows[3] - arrows[2]) * step / .0017f / camera.distance);
        camera.yaw += (rotateKeys[1] - rotateKeys[0]) * dt;
        correctHeight();
    }
    void draw(WildUI &ui) const {
        if (!game)
            return;
        if (live.active || live.hiring) {
            drawLive(ui);
            return;
        }
        static const char *esBiome[] = {"Sabana",   "Gran río",   "Manglares",
                                        "Volcanes", "Gran cañón", "Desierto"};
        static const char *enBiome[] = {"Savanna",   "Great River",  "Mangroves",
                                        "Volcanoes", "Grand Canyon", "Desert"};
        int idx = std::clamp(game->biome, 0, 5), day = game->day, money = game->money;
        std::string biome = english ? enBiome[idx] : esBiome[idx];
        int minutes = int(425 + std::clamp(game->time, 0., 600.) * 2.4) % 1440;
        char buffer[8];
        std::snprintf(buffer, sizeof(buffer), "%02d:%02d", minutes / 60, minutes % 60);
        std::string clock(buffer);
        float w = std::max(1.f, std::min(float(width) - 24.f, 530.f)), x = (width - w) * .5f;
        // La placa usa los mismos filetes y madera del atlas de botones.
        ui.sprite("button", x, 10, w, 66, 0xe6ddc9f2);
        ui.text((english ? "EXPLORE  ·  " : "EXPLORACIÓN  ·  ") + biome, width * .5f, 30, 18, w - 36,
                0xffd989ff, true);
        std::string status = (english ? "Day " : "Día ") + std::to_string(day) + "   ·   " + clock +
                             "   ·   " + (english ? "Balance " : "Saldo ") + std::to_string(money);
        ui.text(live.message.empty() ? status : live.message, width * .5f, 55, 18, w - 34, 0xfff4d2ff);
        const char *es[] = {"Centrar", "Información", "Volver"};
        const char *en[] = {"Center", "Information", "Back"};
        for (int i = 0; i < 3; i++) {
            auto r = button(i);
            ui.sprite(i == 1 ? "primary" : "button", r.x, r.y, r.w, r.h,
                      armed == i ? 0xbcc3aaff : 0xffffffff);
            if (showFocus && focus == i)
                ui.sprite("focus", r.x, r.y, r.w, r.h);
            ui.text(english ? en[i] : es[i], r.x + r.w / 2, r.y + r.h / 2, 18, r.w * .84f);
        }
        if (live.available) {
            auto r = playRect();
            ui.sprite("primary", r.x, r.y, r.w, r.h);
            const char *label = live.busy ? (english ? "Starting..." : "Iniciando...")
                                          : (english ? "Play" : "Jugar");
            ui.text(label, r.x + r.w / 2, r.y + r.h / 2, 19, r.w * .84f);
        }
    }

  private:
    float homeX = 0, homeZ = 0;
    struct HudItem {
        int id;
        Rect r;
    };
    Rect playRect() const { return {width * .5f - 72.f, float(height) - 110.f, 144.f, 46.f}; }
    bool modal() const { return live.hiring || page != 0; }
    float hudHeaderBottom() const {
        float w = float(width);
        bool portrait = height > w * 1.08f;
        float cw = portrait ? std::clamp(w * .285f, 90.f, 121.f) : 184.f * std::clamp(w / 1000, .64f, .78f);
        float mw = portrait ? std::clamp(w * .30f, 96.f, 132.f) : 173.f * std::clamp(w / 1000, .64f, .78f);
        float scale = std::min(1.f, (w - 56 - 10 - 18) / (cw + 2 * mw));
        cw *= scale;
        mw *= scale;
        float ch = cw * 283 / 564, ph = mw * 190 / 376, cy = 8 + std::max(ch * .77f, std::max(ph, 48.f) / 2);
        return std::max({56.f, cy + ph / 2, cy + ch * .23f});
    }
    std::vector<HudItem> liveItems() const {
        std::vector<HudItem> v;
        if (!live.active && !live.hiring) {
            if (live.available)
                v.push_back({90, playRect()});
            return v;
        }
        auto add = [&](int id, float x, float y, float w, float h) { v.push_back({id, {x, y, w, h}}); };
        const float W = float(width), H = float(height);
        if ((live.hiring || page == 3) && page != 4) {
            const float pw = std::min(W - 12, 720.f), ph = std::min(H - 12, H > W ? 640.f : 402.f),
                        x = (W - pw) / 2, y = (H - ph) / 2;
            bool portrait = H > W;
            int cols = portrait ? 2 : 4;
            float gap = 6, pad = 12, cw = (pw - 2 * pad - gap * (cols - 1)) / cols;
            float rowH = (ph - 170 - (portrait ? gap : 0)) / (portrait ? 2 : 1);
            for (int i = 0; i < 4; i++) {
                float cx = x + pad + (i % cols) * (cw + gap), cy = y + 48 + (i / cols) * (rowH + gap);
                add(60 + i, cx + 6, cy + rowH - 44, 44, 44);
                add(70 + i, cx + cw - 50, cy + rowH - 44, 44, 44);
            }
            add(80, x + pw * .5f - 70, y + ph - 64, 140, 44);
            if (live.hiring)
                add(84, x + 19, y + ph - 64, std::min(120.f, pw * .25f), 44);
            else if (live.extra)
                add(81, x + 19, y + ph - 64, std::min(120.f, pw * .25f), 44);
            return v;
        }
        if (page == 1) {
            float pw = std::min(W - 16, 410.f), ph = std::min(H - 16, 300.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            float bh = 44, g = 6;
            add(16, x + 12, y + 50, pw - 24, bh);
            add(18, x + 12, y + 50 + bh + g, pw - 24, bh);
            add(17, x + 12, y + 50 + 2 * (bh + g), pw - 24, bh);
            add(81, x + 12, y + ph - 65, pw - 24, 44);
            return v;
        }
        if (page == 2) {
            float pw = std::min(W - 16, 620.f), ph = std::min(H - 16, 344.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            int cols = 4;
            float gap = 6, cw = (pw - 24 - gap * 3) / cols, ch = (ph - 128 - gap) / 2;
            for (int i = 0; i < 8; i++)
                add(40 + i, x + 12 + (i % cols) * (cw + gap), y + 51 + (i / cols) * (ch + gap), cw, ch);
            add(81, x + pw / 2 - 65, y + ph - 64, 130, 44);
            return v;
        }
        if (page == 4) {
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            float bw = (pw - 36) / 2;
            add(82, x + 12, y + ph - 62, bw, 44);
            add(83, x + 24 + bw, y + ph - 62, bw, 44);
            return v;
        }
        add(10, W - 56, 8, 48, 48);
        bool portrait = H > W * 1.08f;
        float aw = portrait ? std::clamp(W * .20f, 60.f, 82.f) : std::clamp(W * .15f, 96.f, 128.f);
        float ah = portrait ? aw / .715f : aw / 2.17f;
        float gap = 4;
        float top = std::max(72.f, std::min((H - 3 * ah - 2 * gap) * .5f, H - 3 * ah - 2 * gap - 60));
        add(17, W - aw - 10, top, aw, ah);
        add(13, W - aw - 10, top + ah + gap, aw, ah);
        add(14, W - aw - 10, top + 2 * (ah + gap), aw, ah);
        int n = live.extra ? 3 : 2;
        float bw = std::min(100.f, (W - aw - 42) / n), bx = (W - aw - 10 - n * bw - (n - 1) * 6) / 2;
        add(11, bx, H - 54, bw, 44);
        add(12, bx + bw + 6, H - 54, bw, 44);
        if (live.extra)
            add(15, bx + 2 * (bw + 6), H - 54, bw, 44);
        if (tool) {
            float y = hudHeaderBottom() + 8;
            add(19, 12, y, 110, 44);
            if (tool == 1)
                add(20, 128, y, std::min(175.f, W - aw - 150), 44);
        }
        return v;
    }
    int itemAt(float x, float y) const {
        auto a = liveItems();
        for (auto it = a.rbegin(); it != a.rend(); ++it)
            if (it->r.hit(x, y))
                return it->id;
        return -1;
    }
    void choose(int id) {
        if (live.busy && id != 19 && id != 81 && id != 82)
            return;
        if (id == 90) {
            action = "play";
            return;
        }
        if (id == 10) {
            cancelPointer();
            page = 1;
            return;
        }
        if (id == 11) {
            action = "pause";
            return;
        }
        if (id == 12) {
            action = "speed";
            return;
        }
        if (id == 13) {
            tool = 1;
            page = 0;
            showFocus = false;
            feedback.clear();
            return;
        }
        if (id == 14) {
            cancelPointer();
            page = 2;
            return;
        }
        if (id == 15) {
            if (live.extra) {
                cancelPointer();
                page = 3;
                crew = {};
            }
            return;
        }
        if (id == 16) {
            page = 0;
            info = true;
            cancelPointer();
            return;
        }
        if (id == 17) {
            cancelPointer();
            page = 4;
            liveFocus = 82;
            showFocus = true;
            return;
        }
        if (id == 18) {
            page = 0;
            action = "save";
            return;
        }
        if (id == 19) {
            tool = 0;
            feedback.clear();
            return;
        }
        if (id == 20) {
            tool = 0;
            action = "recommended";
            return;
        }
        if (id >= 40 && id < 48) {
            crop = id - 40;
            tool = 2;
            page = 0;
            showFocus = false;
            feedback.clear();
            return;
        }
        if (id >= 60 && id < 64) {
            crew[id - 60] = std::max(0, crew[id - 60] - 1);
            return;
        }
        if (id >= 70 && id < 74) {
            int i = id - 70;
            const int end[] = {250, 300, 250, 300};
            if ((live.hiring || game->time < end[i]) && crew[i] < 999)
                crew[i]++;
            return;
        }
        if (id == 80) {
            int count = 0;
            bool ended = false;
            const int end[] = {250, 300, 250, 300};
            for (int i = 0; i < 4; i++) {
                count += crew[i];
                ended |= !live.hiring && crew[i] > 0 && game->time >= end[i];
            }
            if (count > 0 && !ended)
                action = live.hiring ? "hire" : "extra";
            return;
        }
        if (id == 81) {
            page = 0;
            return;
        }
        if (id == 82) {
            page = 0;
            showFocus = false;
            return;
        }
        if (id == 83) {
            page = 0;
            back = true;
            cancelPointer();
            return;
        }
        if (id == 84) {
            choose(17);
            return;
        }
    }
    int hireCost() const {
        const double time = live.hiring ? 0 : std::max(0., game->time);
        double sum = 0;
        const int wage[] = {live.youngWage, live.youngWage, live.olderWage, live.olderWage},
                  end[] = {250, 300, 250, 300};
        for (int i = 0; i < 4; i++)
            sum += crew[i] * wage[i] * std::max(0., 1 - time / end[i]);
        return int(std::ceil(sum - 1e-10));
    }
    bool pickGround(float x, float y) {
        if (!world)
            return false;
        struct V {
            float x, y, z;
        };
        auto norm = [](V a) {
            float n = std::sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
            return V{a.x / n, a.y / n, a.z / n};
        };
        auto cross = [](V a, V b) {
            return V{a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
        };
        const float pitch = std::clamp(camera.pitch, .08f, 1.48f),
                    dist = std::clamp(camera.distance, 2.f, 300.f);
        V eye{camera.x + dist * std::sin(camera.yaw) * std::cos(pitch), camera.y + dist * std::sin(pitch),
              camera.z + dist * std::cos(camera.yaw) * std::cos(pitch)};
        V f = norm({camera.x - eye.x, camera.y - eye.y, camera.z - eye.z}), right = norm(cross(f, {0, 1, 0})),
          up = cross(right, f);
        float sx = (2 * x / width - 1) * float(width) / height * std::tan(20 * pi / 180),
              sy = (1 - 2 * y / height) * std::tan(20 * pi / 180);
        V ray = norm(
            {f.x + sx * right.x + sy * up.x, f.y + sx * right.y + sy * up.y, f.z + sx * right.z + sy * up.z});
        auto height = [&](float t) {
            float xx = eye.x + ray.x * t, zz = eye.z + ray.z * t;
            return eye.y + ray.y * t - world->heightAt(xx, zz);
        };
        float last = height(0), start = 0;
        if (!std::isfinite(last) || last < 0)
            return false;
        for (float t = .5f; t <= 450; t += .5f) {
            float h = height(t);
            if (!std::isfinite(h))
                return false;
            if (h <= 0) {
                float lo = start, hi = t;
                for (int i = 0; i < 16; i++) {
                    float mid = (lo + hi) * .5f;
                    if (height(mid) > 0)
                        lo = mid;
                    else
                        hi = mid;
                }
                pointX = eye.x + ray.x * hi;
                pointZ = eye.z + ray.z * hi;
                return std::isfinite(pointX) && std::isfinite(pointZ);
            }
            start = t;
        }
        return false;
    }
    bool liveEvent(const SDL_Event &e) {
        if (!live.available && !live.active && !live.hiring)
            return false;
        if (e.type == SDL_EVENT_WINDOW_FOCUS_LOST) {
            cancelPointer();
            groundGesture = false;
            return false;
        }
        bool active = live.active || live.hiring;
        if (e.type == SDL_EVENT_KEY_DOWN && !e.key.repeat) {
            auto k = e.key.key;
            if (k == SDLK_G && !active && live.available) {
                choose(90);
                return true;
            }
            if (active) {
                if (k == SDLK_ESCAPE) {
                    if (page == 4) {
                        page = 0;
                        showFocus = false;
                        return true;
                    }
                    if (live.hiring) {
                        choose(17);
                        return true;
                    }
                    if (modal()) {
                        page = 0;
                        showFocus = false;
                        return true;
                    }
                    if (tool) {
                        tool = 0;
                        return true;
                    }
                    choose(17);
                    return true;
                }
                if (k == SDLK_TAB) {
                    auto a = liveItems();
                    if (!a.empty()) {
                        int idx = -1;
                        for (size_t i = 0; i < a.size(); i++)
                            if (a[i].id == liveFocus)
                                idx = int(i);
                        int delta = (e.key.mod & SDL_KMOD_SHIFT) ? -1 : 1;
                        if (idx < 0)
                            idx = delta > 0 ? 0 : int(a.size()) - 1;
                        else
                            idx = (idx + delta + int(a.size())) % int(a.size());
                        liveFocus = a[idx].id;
                        showFocus = true;
                    }
                    return true;
                }
                if ((k == SDLK_RETURN || k == SDLK_SPACE) && !livePointer && !mouse && touchCount() == 0) {
                    if (tool && !modal() && k == SDLK_RETURN && !showFocus) {
                        if (pickGround(width * .5f, height * .5f)) {
                            action = tool == 1 ? "center" : "plant";
                            tool = 0;
                        } else
                            feedback = english ? "No ground here" : "No hay suelo aquí";
                    } else if (showFocus)
                        choose(liveFocus);
                    else if (k == SDLK_SPACE && !modal())
                        choose(11);
                    return true;
                }
                if (!modal() && k == SDLK_P) {
                    choose(11);
                    return true;
                }
                if (!modal() && k == SDLK_B) {
                    choose(13);
                    return true;
                }
                if (!modal() && k == SDLK_C) {
                    choose(14);
                    return true;
                }
                if (!modal() && k == SDLK_H) {
                    choose(15);
                    return true;
                }
                if (!modal() && k == SDLK_X) {
                    choose(12);
                    return true;
                }
                if (!modal() && k == SDLK_I) {
                    choose(16);
                    return true;
                }
                if (!modal() && k == SDLK_S) {
                    choose(18);
                    return true;
                }
                if (!modal() && tool == 1 && k == SDLK_N) {
                    choose(20);
                    return true;
                }
                if (modal())
                    return true;
            }
        }
        if (active && modal() && e.type == SDL_EVENT_MOUSE_WHEEL)
            return true;
        bool down = (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN && e.button.button == SDL_BUTTON_LEFT) ||
                    e.type == SDL_EVENT_FINGER_DOWN;
        bool up = (e.type == SDL_EVENT_MOUSE_BUTTON_UP && e.button.button == SDL_BUTTON_LEFT) ||
                  e.type == SDL_EVENT_FINGER_UP;
        bool finger = e.type == SDL_EVENT_FINGER_DOWN || e.type == SDL_EVENT_FINGER_UP ||
                      e.type == SDL_EVENT_FINGER_MOTION || e.type == SDL_EVENT_FINGER_CANCELED;
        float x = finger ? e.tfinger.x * width : (down || up ? e.button.x : e.motion.x),
              y = finger ? e.tfinger.y * height : (down || up ? e.button.y : e.motion.y);
        if (down) {
            int id = itemAt(x, y);
            if (livePointer)
                return true;
            if (id >= 0 || (active && modal())) {
                livePointer = true;
                liveTouch = finger;
                liveFinger = finger ? e.tfinger.fingerID : 0;
                liveArmed = id;
                pressX = x;
                pressY = y;
                showFocus = false;
                if (id >= 0)
                    liveFocus = id;
                return true;
            }
            if (active && tool && !live.busy) {
                if (touchCount() || mouse) {
                    groundGesture = false;
                    return false;
                }
                groundGesture = true;
                liveFinger = finger ? e.tfinger.fingerID : 0;
                liveTouch = finger;
                pressX = x;
                pressY = y;
                liveDragged = false;
            }
            return false;
        }
        if (livePointer) {
            if (finger != liveTouch || (finger && e.tfinger.fingerID != liveFinger))
                return true;
            if (e.type == SDL_EVENT_FINGER_CANCELED) {
                livePointer = false;
                liveArmed = -1;
                return true;
            }
            if (up) {
                int id = liveArmed;
                livePointer = false;
                liveArmed = -1;
                if (id >= 0 && itemAt(x, y) == id)
                    choose(id);
                return true;
            }
            return true;
        }
        if (groundGesture) {
            if (finger != liveTouch || (finger && e.tfinger.fingerID != liveFinger)) {
                groundGesture = false;
                return false;
            }
            if (e.type == SDL_EVENT_MOUSE_MOTION || e.type == SDL_EVENT_FINGER_MOTION)
                if (std::hypot(x - pressX, y - pressY) >= 12)
                    liveDragged = true;
            if (e.type == SDL_EVENT_FINGER_CANCELED) {
                groundGesture = false;
                return false;
            }
            if (up) {
                bool tap = !liveDragged && std::hypot(x - pressX, y - pressY) < 12;
                groundGesture = false;
                if (tap && itemAt(x, y) < 0 && !live.busy && pickGround(x, y)) {
                    action = tool == 1 ? "center" : "plant";
                    tool = 0;
                } else if (tap && !liveDragged)
                    feedback = english ? "No ground here" : "No hay suelo aquí";
                return false;
            }
        }
        return active && modal();
    }
    void drawLive(WildUI &ui) const {
        const float W = float(width), H = float(height);
        bool portrait = H > W * 1.08f;
        auto text = [&](const std::string &s, float x, float y, float size, float max,
                        uint32_t color = 0xfff4d2ff) { ui.text(s, x, y, size, max, color); };
        auto button = [&](const HudItem &i, const std::string &label, bool primary = false,
                          bool enabled = true) {
            auto r = i.r;
            ui.sprite(primary ? "primary" : "button", r.x, r.y, r.w, r.h, enabled ? 0xffffffff : 0x888888bb);
            if (showFocus && liveFocus == i.id)
                ui.sprite("focus", r.x, r.y, r.w, r.h);
            text(label, r.x + r.w / 2, r.y + r.h / 2, 17, r.w * .84f);
        };
        auto items = liveItems();
        if ((live.hiring || page == 3) && page != 4) {
            bool hirePortrait = H > W;
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 12, 720.f), ph = std::min(H - 12, hirePortrait ? 640.f : 402.f),
                  x = (W - pw) / 2, y = (H - ph) / 2;
            ui.sprite("panel", x, y, pw, ph);
            text(live.hiring ? (english ? "Hire your team" : "Contrata tu equipo")
                             : (english ? "Additional staff" : "Ampliar el equipo"),
                 W / 2, y + 32, 21, pw * .8f, 0xffd989ff);
            int cols = hirePortrait ? 2 : 4;
            float gap = 6, pad = 12, cw = (pw - 2 * pad - gap * (cols - 1)) / cols,
                  rowH = (ph - 170 - (hirePortrait ? gap : 0)) / (hirePortrait ? 2 : 1);
            const char *es[] = {"Hombre joven", "Mujer joven", "Hombre mayor", "Mujer mayor"};
            const char *en[] = {"Young man", "Young woman", "Older man", "Older woman"};
            const int wage[] = {live.youngWage, live.youngWage, live.olderWage, live.olderWage};
            for (int i = 0; i < 4; i++) {
                float cx = x + pad + (i % cols) * (cw + gap), cy = y + 48 + (i / cols) * (rowH + gap);
                float art = std::min({135.f, cw * .72f, rowH * .51f});
                ui.sprite("hud-portrait" + std::to_string(i), cx + (cw - art) / 2, cy + 5, art, art);
                text(english ? en[i] : es[i], cx + cw / 2, cy + art + 17, 15, cw - 12);
                text(std::to_string(wage[i]) + (english ? " / day" : " / día"), cx + cw / 2, cy + art + 36,
                     14, cw - 12, 0xffd989ff);
                text(std::to_string(crew[i]), cx + cw / 2, cy + rowH - 21, 18, std::max(1.f, cw - 90));
            }
            text((english ? "Cost " : "Coste ") + std::to_string(hireCost()) + "  ·  " +
                     (english ? "Balance " : "Saldo ") + std::to_string(game->money),
                 W / 2, y + ph - 86, 16, pw - 26, hireCost() > game->money ? 0xff8a70ff : 0xffe6adff);
            int count = 0;
            for (int n : crew)
                count += n;
            for (const auto &i : items) {
                if (i.id >= 60 && i.id < 64)
                    button(i, "-");
                else if (i.id >= 70 && i.id < 74)
                    button(i, "+");
                else if (i.id == 80)
                    button(i, english ? "Confirm" : "Confirmar", true, count > 0);
                else if (i.id == 81)
                    button(i, english ? "Cancel" : "Cancelar");
                else if (i.id == 84)
                    button(i, english ? "Back" : "Volver");
            }
            if (!live.message.empty())
                text(live.message, W / 2, y + ph - 106, 14, pw - 30);
            return;
        }
        if (page == 4) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            ui.sprite("panel", x, y, pw, ph);
            text(english ? "Return to menu?" : "¿Volver al menú?", W / 2, y + 39, 22, pw - 36, 0xffd989ff);
            text(english ? "Unsaved progress will be lost." : "Se perderá el progreso no guardado.", W / 2,
                 y + 93, 16, pw - 36);
            for (const auto &i : items)
                if (i.id == 82)
                    button(i, english ? "Cancel" : "Cancelar", true);
                else if (i.id == 83)
                    button(i, english ? "Return" : "Volver");
            return;
        }
        if (page == 1 || page == 2) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = page == 1 ? std::min(W - 16, 410.f) : std::min(W - 16, 620.f),
                  ph = page == 1 ? std::min(H - 16, 300.f) : std::min(H - 16, 344.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            ui.sprite("panel", x, y, pw, ph);
            text(page == 1 ? (english ? "Menu" : "Menú") : (english ? "Choose a crop" : "Elige un cultivo"),
                 W / 2, y + 30, 21, pw * .8f, 0xffd989ff);
            const char *es[] = {"Mijo", "Girasol", "Sorgo", "Maíz", "Batata", "Algodón", "Yuca", "Plátano"};
            const char *en[] = {"Millet",       "Sunflower", "Sorghum", "Maize",
                                "Sweet potato", "Cotton",    "Cassava", "Banana"};
            const int prices[] = {5, 18, 6, 8, 10, 100, 12, 150};
            for (const auto &i : items) {
                if (i.id >= 40 && i.id < 48) {
                    int n = i.id - 40;
                    auto r = i.r;
                    ui.sprite("button", r.x, r.y, r.w, r.h);
                    float art = std::max(0.f, std::min(r.h * .45f, r.w * .56f));
                    ui.sprite("hud-crop" + std::to_string(n), r.x + (r.w - art) / 2, r.y + 3, art, art);
                    text(english ? en[n] : es[n], r.x + r.w / 2, r.y + r.h * .64f, 14, r.w - 8);
                    text(std::to_string(prices[n]), r.x + r.w / 2, r.y + r.h * .82f, 13, r.w - 8, 0xffd989ff);
                    if (showFocus && liveFocus == i.id)
                        ui.sprite("focus", r.x, r.y, r.w, r.h);
                } else if (i.id == 16)
                    button(i, english ? "Campaign information" : "Información de partida");
                else if (i.id == 18)
                    button(i, english ? "Save copy · new slot" : "Guardar copia · nueva ranura");
                else if (i.id == 17)
                    button(i, english ? "Back to menu" : "Volver al menú");
                else if (i.id == 81)
                    button(i, english ? "Close" : "Cerrar");
            }
            return;
        }
        float menuX = W - 56, clockW = portrait ? std::clamp(W * .285f, 90.f, 121.f)
                                                : 184.f * std::clamp(W / 1000, .64f, .78f);
        float moneyW =
            portrait ? std::clamp(W * .30f, 96.f, 132.f) : 173.f * std::clamp(W / 1000, .64f, .78f);
        float scale = std::min(1.f, (menuX - 10 - 18) / (clockW + 2 * moneyW));
        clockW *= scale;
        moneyW *= scale;
        float clockH = clockW * 283 / 564, plateH = moneyW * 190 / 376,
              cy = 8 + std::max(clockH * .77f, std::max(plateH, 48.f) / 2);
        float cx = 10, mx = cx + clockW + 6, dx = mx + moneyW + 6;
        ui.sprite("hud-clock", cx, cy - clockH * .77f, clockW, clockH);
        ui.sprite("hud-money", mx, cy - moneyW * 180 / 384 / 2, moneyW, moneyW * 180 / 384);
        ui.sprite("hud-days", dx, cy - plateH / 2, moneyW, plateH);
        int minutes = int(425 + std::clamp(game->time, 0., 600.) * 2.4) % 1440;
        char clock[8];
        std::snprintf(clock, sizeof(clock), "%02d:%02d", minutes / 60, minutes % 60);
        text(clock, cx + clockW * .51f, cy + clockH * .03f, std::min(22.f, clockW * .17f), clockW * .46f);
        std::string balance = std::to_string(game->money);
        if (game->money >= 1000) {
            const int tenths = int((int64_t(game->money) + 50) / 100);
            balance = std::to_string(tenths / 10);
            if (tenths % 10)
                balance += (english ? "." : ",") + std::to_string(tenths % 10);
            balance += "K";
        }
        text(balance, mx + moneyW * .65f, cy, std::min(20.f, moneyW * .17f), moneyW * .5f);
        text((english ? "Day " : "Día ") + std::to_string(game->day), dx + moneyW * .67f, cy,
             std::min(17.f, moneyW * .17f), moneyW * .53f);
        const float ex = dx + moneyW + 10;
        if (menuX - ex >= 170) {
            ui.sprite("button", ex, cy - 28, 174, 56, 0x9a77dfff);
            ui.sprite("hud-energy", ex + 4, cy - 23, 46, 46);
            text(english ? "Awakening" : "Despertar", ex + 107, cy - 9, 16, 104, 0xffdb94ff);
            text(std::to_string(live.energy) + " / 100", ex + 107, cy + 9, 15, 104);
        }
        for (const auto &i : items) {
            auto r = i.r;
            if (i.id == 10) {
                ui.sprite("hud-menu", r.x, r.y, r.w, r.h);
                if (showFocus && liveFocus == i.id)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 13 || i.id == 14 || i.id == 17) {
                std::string key = i.id == 13 ? "build" : i.id == 14 ? "grow" : "home";
                ui.sprite("hud-" + key + (portrait ? "-portrait" : "-landscape"), r.x, r.y, r.w, r.h);
                const char *s = i.id == 13   ? (english ? "Build" : "Construir")
                                : i.id == 14 ? (english ? "Grow" : "Cultivar")
                                             : (english ? "Back" : "Volver");
                text(s, r.x + r.w * (portrait ? .5f : .65f), r.y + r.h * (portrait ? .72f : .55f),
                     portrait ? 14 : 15, r.w * (portrait ? .86f : .48f));
                if (showFocus && liveFocus == i.id)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 11)
                button(i, live.paused ? (english ? "Resume" : "Continuar") : (english ? "Pause" : "Pausa"));
            else if (i.id == 12)
                button(i, std::to_string(live.speed) + "x");
            else if (i.id == 15)
                button(i, english ? "Hire" : "Contratar", false, live.extra);
            else if (i.id == 19)
                button(i, english ? "Cancel" : "Cancelar");
            else if (i.id == 20)
                button(i, english ? "Recommended site" : "Lugar recomendado");
        }
        if (tool && !modal()) {
            // Enter proyecta el centro de pantalla sobre el terreno.
            for (int d : {-1, 1}) {
                float a = d < 0 ? -12.f : 5.f;
                ui.sprite("white", W / 2 + a - 1, H / 2 - 2, 9, 4, 0x382111dd);
                ui.sprite("white", W / 2 - 2, H / 2 + a - 1, 4, 9, 0x382111dd);
                ui.sprite("white", W / 2 + a, H / 2 - 1, 7, 2, 0xffe6adff);
                ui.sprite("white", W / 2 - 1, H / 2 + a, 2, 7, 0xffe6adff);
            }
        }
        std::string message = !live.message.empty() ? live.message : feedback;
        if (message.empty() && tool)
            message = tool == 1 ? (english ? "Tap the ground to build" : "Pulsa el suelo para construir")
                                : (english ? "Tap the ground to plant" : "Pulsa el suelo para sembrar");
        if (message.empty() && !tool && live.raid)
            message = english ? "Raid in progress" : "Incursión en curso";
        if (message.empty() && !tool && !live.center)
            message = english ? "Build a center near the village" : "Construye un centro cerca del poblado";
        if (message.empty() && !tool && live.center && game->plants == 0 && game->time < 300)
            message = english ? "Choose a crop and plant it" : "Elige un cultivo y siembra en el terreno";
        if (!message.empty()) {
            float w = std::min(350.f, W * .64f), y = hudHeaderBottom() + 8 + (tool ? 50.f : 0.f);
            ui.sprite("button", 12, y, w, 42);
            text(message, 12 + w / 2, y + 21, 14, w - 20);
        }
    }
    void correctHeight() {
        if (!world)
            return;
        float vertical = camera.distance * std::sin(camera.pitch),
              horizontal = camera.distance * std::cos(camera.pitch);
        float dx = std::sin(camera.yaw) * horizontal, dz = std::cos(camera.yaw) * horizontal;
        camera.y = world->heightAt(camera.x, camera.z) + .18f;
        for (int i = 1; i <= 32; ++i) {
            float t = i / 32.f;
            float h = world->heightAt(camera.x + dx * t, camera.z + dz * t) + .18f + 1.82f * t - vertical * t;
            camera.y = std::max(camera.y, h);
        }
    }
};\n