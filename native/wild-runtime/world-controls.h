#pragma once
#include "wild-ui.h"
#include "world-frame.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <string>

// Cámara e interfaz de exploración: no poseen ni modifican la partida.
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
    void open(const WorldFrame &frame, const Campaign &campaign, const Preferences &prefs) {
        world = &frame;
        game = &campaign;
        english = prefs.english;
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
        camera.x = homeX;
        camera.z = homeZ;
        const bool canyon = game && game->biome == 4 && world && !world->items.empty();
        camera.yaw = canyon ? 1.21f : .5f;
        camera.pitch = canyon ? .64f : .4107963f;
        camera.distance = std::min(65.f, (canyon ? 52.f : 38.f) * portraitScale());
        correctHeight();
    }
    void cancelPointer() {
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
        if (!std::isfinite(dt) || dt <= 0)
            return;
        dt = std::min(dt, .1f);
        float step = dt * camera.distance * .55f;
        pan((arrows[0] - arrows[1]) * step / .0017f / camera.distance,
            (arrows[3] - arrows[2]) * step / .0017f / camera.distance);
        camera.yaw += (rotateKeys[1] - rotateKeys[0]) * dt;
        correctHeight();
    }
    void draw(WildUI &ui) const {
        if (!game)
            return;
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
        ui.text(status, width * .5f, 55, 18, w - 34, 0xfff4d2ff);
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
    }

  private:
    float homeX = 0, homeZ = 0;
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
};
