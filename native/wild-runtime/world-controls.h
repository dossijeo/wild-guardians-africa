#pragma once
#include "wild-ui.h"
#include "world-frame.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <optional>
#include <sstream>
#include <string>
#include <vector>

// Cámara e interfaz de exploración: no poseen ni modifican la partida.
struct LiveTarget {
    std::string id;
    float x = 0, y = 0, z = 0, radius = 0;
    bool eligible = false;
};
struct LiveHud {
    int energy = 0, outcome = 0;
    bool available = false, active = false, busy = false, paused = false, hiring = false, center = false,
         raid = false, extra = false;
    int speed = 1;
    int youngWage = 40, olderWage = 30;
    std::vector<LiveTarget> beasts, crops;
    std::vector<LiveTarget> blessings, repairs;
    // Orden WebGPU: shield, growth, multiply, attack.
    std::array<bool, 4> unlocked{}, enabled{};
    std::array<int, 5> capacity{}, cost{};
    float cooldown = 0;
    bool canWall = false, canCenter = false, canBless = false, canRepair = false;
    std::string message;
    bool saveConfirmation = false;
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
    float travelDestX = 0, travelDestZ = 0;
    int page = 0, tool = 0, liveArmed = -1, liveFocus = 0, hoverCard = -1;
    bool wallStarted = false, pointerAim = false;
    float cursorX = 0, cursorY = 0;
    float pressX = 0, pressY = 0;
    bool groundGesture = false;
    SDL_FingerID liveFinger = 0;
    bool livePointer = false, liveTouch = false, liveDragged = false;
    bool wasHiring = false;
    std::string feedback;
    std::string hiringInstruction_;
    std::vector<std::string> hiringLines_;
    std::size_t hiringPage_ = 0;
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
    bool allowsActing() const noexcept { return !reducedMotion; }
    WorldCamera camera;
    bool info = false, back = false;
    LiveHud live;
    std::string action;
    std::string targetId;
    int material = 0;
    float startX = 0, startZ = 0;
    float pointX = 0, pointZ = 0;
    int crop = 0;
    std::array<int, 4> crew{};
    struct GuideScreenPoint {
        float x = 0, y = 0;
    };
    // The selected tool is local. Only the authority can supply a placement target.
    std::string guideTool() const { return tool == 1 ? "center" : tool == 2 ? "plant" : ""; }
    // Pass exactly the camera sent to the renderer, including intro zoom/pitch.
    // The host must also suppress this while its own campaign card is open.
    std::optional<GuideScreenPoint> guideProjection(float x, float z, const WorldCamera &cam) const {
        if (!world || guideTool().empty() || modal() || width <= 0 || height <= 0 || !std::isfinite(x) ||
            !std::isfinite(z) || !std::isfinite(cam.x) || !std::isfinite(cam.y) || !std::isfinite(cam.z) ||
            !std::isfinite(cam.yaw) || !std::isfinite(cam.pitch) || !std::isfinite(cam.distance))
            return std::nullopt;
        const float y = world->heightAt(x, z);
        if (!std::isfinite(y))
            return std::nullopt;
        const float pitch = std::clamp(cam.pitch, .08f, 1.48f), dist = std::clamp(cam.distance, 2.f, 300.f);
        const float sy = std::sin(cam.yaw), cy = std::cos(cam.yaw), sp = std::sin(pitch),
                    cp = std::cos(pitch);
        const float ex = cam.x + dist * sy * cp, ey = cam.y + dist * sp, ez = cam.z + dist * cy * cp;
        const float dx = x - ex, dy = y - ey, dz = z - ez;
        const float depth = dx * (-sy * cp) + dy * (-sp) + dz * (-cy * cp);
        if (!std::isfinite(depth) || depth <= .1f || depth > 450.f)
            return std::nullopt;
        const float k = std::tan(20.f * pi / 180.f), aspect = float(width) / height;
        const float px = (.5f + (dx * cy - dz * sy) / (depth * k * aspect) * .5f) * width;
        const float py = (.5f - (dx * (-sy * sp) + dy * cp + dz * (-cy * sp)) / (depth * k) * .5f) * height;
        if (!std::isfinite(px) || !std::isfinite(py) || px < 0 || py < 0 || px >= width || py >= height)
            return std::nullopt;
        return GuideScreenPoint{px, py};
    }
    std::vector<WorldEffect> preview() const {
        if (!world || !tool || modal())
            return {};
        const float u = pointerAim ? cursorX : width * .5f, v = pointerAim ? cursorY : height * .5f;
        if (pointerAim && itemAt(u, v) >= 0)
            return {};
        if (tool >= 5) {
            const auto &list = tool == 9 ? live.repairs : tool == 8 ? live.blessings : tool == 7 ? live.beasts : live.crops;
            const auto *selected = targetAt(u, v, list);
            if (!selected)
                return {};
            return {{"aim", selected->x, selected->y, selected->z, std::max(.65f, selected->radius)}};
        }
        float x, z;
        if (!groundAt(u, v, x, z))
            return {};
        std::vector<WorldEffect> out{{"aim", x, world->heightAt(x, z), z, tool == 4 ? 1.95f : .65f}};
        if (tool == 3 && wallStarted)
            out.push_back({"wall", startX, world->heightAt(startX, startZ), startZ, 1, 0, 1, x,
                           world->heightAt(x, z), z});
        return out;
    }
    float playbackLeft() const {
        const float side=std::min(100.f,(width-178.f)*.5f);
        const int extras=int(live.extra)+int(width-56-header().energyX()<180);
        return width-156.f-extras*(side+7);
    }
    bool bloqueaReloj() const { return live.hiring || page != 0; }
    // Presentation only; changing a page never consumes the tutorial ticket.
    void setHiringInstruction(const std::string &text) {
        if (hiringInstruction_ == text) return;
        hiringInstruction_ = text; hiringPage_ = 0; reflowHiringInstruction();
    }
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
    int testLiveFocus() const { return showFocus ? liveFocus : -1; }
    float testHiringFooter() const { return cards(true).footer(); }
    bool testCompactHiring() const { return compactHiring(); }
    std::array<std::array<float, 4>, 2> testHiringStatusRects() const {
        const auto g = cards(true);
        const float available = g.w - 2 * g.pad, footer = g.footer();
        const bool compact = compactHiring();
        const float costFont = compact ? 13.f : 16.f, noticeFont = compact ? 12.f : 14.f;
        return {{{float(width) / 2 - available / 2, footer - 14 - costFont / 2, available, costFont},
                 {float(width) / 2 - available / 2, (compact ? footer - 29 : footer - 33) - noticeFont / 2,
                  available, noticeFont}}};
    }
    std::size_t testHiringPages() const { return hiringPageCount(); }
    std::size_t testHiringPage() const { return hiringPage_; }
    const std::vector<std::string> &testHiringLines() const { return hiringLines_; }
    std::array<float, 4> testHiringInstructionRect() const {
        auto grid = cards(true);
        auto r = grid.tile(3);
        return {grid.x + grid.pad, r.y + r.h + (compactHiring() ? 0.f : 3.f), grid.w - 2 * grid.pad,
                instructionHeight() + (compactHiring() ? 0.f : 2.f)};
    }
    std::array<float, 4> testHiringTile(int i) const {
        auto r = cards(true).tile(i);
        return {r.x, r.y, r.w, r.h};
    }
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
        setHiringInstruction({});
        info = back = false;
        wallStarted = false;
        pointerAim = false;
        targetId.clear();
        material = 0;
        startX = startZ = 0;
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
        const bool changed = width != std::max(1,w) || height != std::max(1,h);
        width = std::max(1, w);
        height = std::max(1, h);
        if (changed && !hiringInstruction_.empty()) reflowHiringInstruction();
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
    void focusCenter(float x, float z, bool setHome = true) {
        if (!world || !std::isfinite(x) || !std::isfinite(z) || !std::isfinite(world->heightAt(x, z)))
            return;
        if (setHome) {
            homeX = x;
            homeZ = z;
        }
        travelDestX = x;
        travelDestZ = z;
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
            showFocus = false;
            liveFocus = 0;
            hoverCard = -1;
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
            camera.x = travelX + (travelDestX - travelX) * e;
            camera.z = travelZ + (travelDestZ - travelZ) * e;
            if (travelAge >= .6f)
                traveling = false;
        }
        float step = dt * camera.distance * .55f;
        pan((arrows[0] - arrows[1]) * step / .0017f / camera.distance,
            (arrows[3] - arrows[2]) * step / .0017f / camera.distance);
        camera.yaw += (rotateKeys[1] - rotateKeys[0]) * dt;
        correctHeight();
    }
    void draw(WildUI &ui, bool assetWarning = false, bool reading = false) const {
        if (!game)
            return;
        if (live.active || live.hiring) {
            drawLive(ui, assetWarning, reading);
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
            const char *label =
                live.busy ? (english ? "Starting..." : "Iniciando...") : (english ? "Play" : "Jugar");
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
    bool modal() const { return live.outcome || live.hiring || page != 0; }
    struct Header {
        float clockW, moneyW, cy;
        float moneyX() const { return 16 + clockW; }
        float daysX() const { return moneyX() + moneyW + 6; }
        float energyX() const { return daysX() + moneyW + 10; }
    };
    Header header() const {
        const float w = float(width);
        const bool portrait = height > w * 1.08f;
        float cw = portrait ? std::clamp(w * .285f, 90.f, 121.f) : 184.f * std::clamp(w / 1000, .64f, .78f);
        float mw = portrait ? std::clamp(w * .30f, 96.f, 132.f) : 173.f * std::clamp(w / 1000, .64f, .78f);
        float scale = std::min(1.f, (w - 84) / (cw + 2 * mw));
        cw *= scale;
        mw *= scale;
        return {cw, mw, 8 + std::max(cw * 283 / 564 * .77f, std::max(mw * 190 / 376, 48.f) / 2)};
    }
    float hudHeaderBottom() const {
        auto h = header();
        return std::max({56.f, h.cy + h.moneyW * 95 / 376, h.cy + h.clockW * 283 / 564 * .23f});
    }
    // The painter, pointer hit tests and keyboard traversal share this grid.
    struct Sheet {
        float x, y, w, h, top, pad, gap, bottom;
        int count, cols;
        float footer() const { return y + h - (top < 43 ? 65 : top < 60 ? 72 : 84); }
        Rect tile(int index) const {
            int rows = (count + cols - 1) / cols;
            float cw = (w - 2 * pad - gap * (cols - 1)) / cols,
                  ch = (h - top - bottom - gap * (rows - 1)) / rows;
            int last = std::min(cols, count - index / cols * cols);
            return {x + pad + (index % cols + .5f * (cols - last)) * (cw + gap),
                    y + top + index / cols * (ch + gap), cw, ch};
        }
    };
    bool compactHiring() const {
        return width < 600 && height < 400 && live.hiring && !hiringInstruction_.empty();
    }
    bool repairAvailable() const {
        return live.canRepair && std::any_of(live.repairs.begin(), live.repairs.end(),
            [](const LiveTarget &t) { return t.eligible && !t.id.empty(); });
    }
    Sheet cards(bool staff = false) const {
        float W = float(width), H = float(height);
        bool narrow = W < 600, shortScreen = H < 450, tiny = narrow && H < 400;
        int count = staff ? 4 : page == 2 ? 8 : page == 6 ? (repairAvailable() ? 3 : 2) : page == 7 ? 4 : 5;
        int cols = std::min(count, narrow ? 2 : page == 8 ? (W >= 720 ? 5 : 3) : 4);
        int rows = (count + cols - 1) / cols;
        float w = std::min(W - 16, cols * 175.f + 74), pad = narrow ? 28.f : shortScreen ? 29.f : 40.f;
        float top = tiny          ? 40.f
                    : shortScreen ? 51.f
                                  : 74.f,
              bottom = staff ? (tiny          ? 105.f
                                : shortScreen ? 118.f
                                              : 148.f)
                             : (tiny          ? 68.f
                                : shortScreen ? 78.f
                                              : 95.f);
        if (staff && compactHiring()) {
            top = 28.f;
            pad = 12.f;
            bottom = 101.f;
        }
        if (staff && live.hiring && !hiringInstruction_.empty())
            bottom += instructionHeight();
        float gap = shortScreen ? 4.f : 10.f;
        float h = std::min(H - 16, top + bottom + (rows - 1) * gap + rows * (staff ? 240.f : 190.f));
        return {(W - w) / 2, (H - h) / 2, w, h, top, pad, gap, bottom, count, cols};
    }
    static std::size_t utf8Count(const std::string &text) {
        std::size_t n = 0;
        for (unsigned char c : text)
            if ((c & 0xc0) != 0x80)
                ++n;
        return n;
    }
    // Prefer the entire narration. Reserve paging controls only when the
    // extra lines would take space needed by the hiring cards.
    bool pageHiring() const {
        if (compactHiring()) return hiringLines_.size() > 2;
        const int rows = width < 600 ? 2 : 1;
        const float spare = height - 16.f - 74.f - 148.f - (rows - 1) * 10.f - rows * 170.f;
        return hiringLines_.size() > 4 && hiringLines_.size() * 17.f + 8.f > spare;
    }
    float instructionHeight() const {
        if (compactHiring())
            return 44.f;
        return pageHiring() ? 76.f : std::max(76.f, float(hiringLines_.size()) * 17.f + 8.f);
    }
    std::size_t hiringPageCount() const {
        constexpr std::size_t perPage = 2;
        return pageHiring() ? (hiringLines_.size() + perPage - 1) / perPage : (hiringLines_.empty() ? 0 : 1);
    }
    void reflowHiringInstruction() {
        hiringLines_.clear();
        if (hiringInstruction_.empty())
            return;
        auto grid = cards(true);
        const float font = height < 450 ? 13.f : 14.f;
        const float side = compactHiring() ? 104.f : 12.f;
        const auto limit = std::max<std::size_t>(
            8, static_cast<std::size_t>((grid.w - 2 * grid.pad - side) / (font * .68f)));
        std::istringstream input(hiringInstruction_);
        std::string word, line;
        while (input >> word) {
            if (!line.empty() && utf8Count(line) + 1 + utf8Count(word) > limit) {
                hiringLines_.push_back(std::move(line));
                line.clear();
            }
            if (!line.empty())
                line += ' ';
            line += word;
        }
        if (!line.empty())
            hiringLines_.push_back(std::move(line));
        if (hiringPageCount())
            hiringPage_ = std::min(hiringPage_, hiringPageCount() - 1);
        else
            hiringPage_ = 0;
    }
    // Same corner sizes and tile positions as drawLoadingFrame and paper in Wild UI.
    void paper(WildUI &ui, float x, float y, float w, float h, float top, const std::string &title) const {
        float c = std::min({w * .15f, h * .31f, top < 60 ? 51.f : 76.f}), ch = c * .825f, inset = c * .32f,
              dx = c * .966f;
        ui.sprite("frame_center", x + inset, y + inset, w - inset * 2, h - inset * 2);
        ui.sprite("frame_top", x + dx, y + c * .22f, w - 2 * dx, c * .19f);
        ui.sprite("frame_bottom", x + dx, y + h - c * .45f, w - 2 * dx, c * .1975f);
        ui.sprite("frame_left", x + c * .245f, y + c * .79f, c * .19f, h - c * 1.58f);
        ui.sprite("frame_right", x + w - c * .4325f, y + c * .79f, c * .19f, h - c * 1.58f);
        ui.sprite("frame_tl", x, y, c, ch);
        ui.sprite("frame_tr", x + w - c, y, c, ch);
        ui.sprite("frame_bl", x, y + h - ch, c, ch);
        ui.sprite("frame_br", x + w - c, y + h - ch, c, ch);
        float ph = std::min(top - 7, w * .16f), pw = std::min(w - c * 2, ph * 5.7f);
        ui.sprite("sheet-title", x + (w - pw) * .5f, y, pw, ph);
        ui.text(title, x + w / 2, y + ph * .5f, ph * .5f, pw * .75f, 0xfff2d5ff, true);
    }
    void choice(WildUI &ui, const HudItem &item, const std::string &icon, const std::string &label,
                const std::string &detail, bool enabled, bool priced) const {
        auto r = item.r;
        bool selected = enabled && (showFocus ? liveFocus == item.id : hoverCard == item.id);
        if (r.h < 91) {
            float d = std::min(r.w * .32f, r.h - 7), w = r.w - d - 16, mid = r.x + d + 9 + w * .5f;
            ui.sprite(selected ? "primary" : "button", r.x, r.y, r.w, r.h, enabled ? 0xffffffff : 0xbdb3a8ff);
            ui.sprite(icon, r.x + 6, r.y + (r.h - d) / 2, d, d);
            ui.text(label, mid, r.y + r.h * .35f, 14, w);
            if (priced)
                ui.sprite("hud-coin", mid - 20, r.y + r.h * .68f - 7, 13, 14);
            ui.text(detail, mid + (priced ? 8 : 0), r.y + r.h * .68f, 13, w, 0xffd675ff);
            if (showFocus && liveFocus == item.id)
                ui.sprite("focus", r.x, r.y, r.w, r.h);
            return;
        }
        ui.sprite(selected ? "sheet-chosen" : "sheet-card", r.x, r.y, r.w, r.h,
                  enabled ? 0xffffffff : 0xbdb3a8ff);
        float size = std::min(r.w * .78f, r.h * .53f), mid = r.x + r.w / 2;
        ui.sprite(icon, mid - size / 2, r.y + (r.h * .61f - size) / 2, size, size,
                  enabled ? 0xffffffff : 0xaca8a1ff);
        float font = std::clamp(r.h * .13f, 13.f, 19.f);
        ui.text(label, mid, r.y + r.h * (detail.empty() ? .79f : .718f), font, r.w - 12,
                enabled ? 0xfff4d2ff : 0xead8c3ff);
        if (!detail.empty()) {
            float cy = r.y + r.h * .866f;
            float coin = priced ? std::min(20.f, font * 1.05f) : 0.f;
            float textWidth = std::min(r.w - 16 - coin, float(detail.size()) * font * .59f);
            if (priced)
                ui.sprite("hud-coin", mid - (textWidth + coin) / 2 - 1, cy - coin / 2, coin * .89f, coin);
            ui.text(detail, mid + coin * .5f, cy, std::min(16.f, font * .92f), textWidth,
                    enabled ? 0xffd675ff : 0xe9ceb5ff);
        }
        if (showFocus && liveFocus == item.id)
            ui.sprite("focus", r.x, r.y, r.w, r.h);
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
        if (live.outcome) {
            const float w = std::min(190.f, (W - 68.f) * .5f);
            if (live.outcome > 0) add(170, W/2 - w - 6, H/2 + 22, w, 46);
            add(171, live.outcome > 0 ? W/2 + 6 : (W-w)/2, H/2 + 22, w, 46);
            return v;
        }
        if ((live.hiring || page == 3) && page != 4) {
            const auto grid = cards(true);
            for (int i = 0; i < 4; i++) {
                auto t = grid.tile(i);
                float y = t.y + t.h - (compactHiring() ? 44 : t.h < 150 ? 49 : 54);
                add(60 + i, t.x + 6, y, 44, 44);
                add(70 + i, t.x + t.w - 50, y, 44, 44);
            }
            if (live.hiring && hiringPageCount() > 1) {
                const auto t = grid.tile(3);
                const float y = t.y + t.h + (compactHiring() ? 0.f : 35.f);
                add(160, compactHiring() ? grid.x + grid.pad : W / 2 - 92, y, 44, 44);
                add(161, compactHiring() ? grid.x + grid.w - grid.pad - 44 : W / 2 + 48, y, 44, 44);
            }
            float cy = grid.footer();
            bool canLeave = live.hiring || live.extra;
            float w = std::min(146.f, (grid.w - 2 * grid.pad - 14) / 2);
            add(80, W / 2 + (canLeave ? 7 : -w / 2), cy, w, 44);
            if (canLeave)
                add(live.hiring ? 84 : 81, W / 2 - w - 7, cy, w, 44);
            return v;
        }
        if (page == 1) {
            float pw = std::min(W - 16, 410.f), ph = std::min(H - 16, 300.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            float bh = 44, g = 6;
            add(16, x + 32, y + 60, pw - 64, bh);
            add(18, x + 32, y + 60 + bh + g, pw - 64, bh);
            add(17, x + 32, y + 60 + 2 * (bh + g), pw - 64, bh);
            add(81, x + 32, y + ph - 77, pw - 64, 44);
            return v;
        }
        if (page == 2 || page == 6 || page == 7 || page == 8) {
            const auto grid = cards();
            // The WebGPU crop picker sorts by price. Keep the actual balance IDs.
            constexpr int order[] = {0, 2, 3, 4, 6, 1, 5, 7};
            for (int i = 0; i < grid.count; i++) {
                int id = page == 2 ? 40 + order[i] : (page == 6 ? 100 : page == 7 ? 110 : 120) + i;
                v.push_back({id, grid.tile(i)});
            }
            add(81, W / 2 - 65, grid.y + grid.h - grid.bottom + (grid.top < 43 ? 4 : 9), 130, 44);
            return v;
        }
        if (page == 9 || page == 4) {
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            float bw = (pw - 76) / 2;
            add(page == 9 ? 130 : 82, x + 32, y + ph - 74, bw, 44);
            add(page == 9 ? 131 : 83, x + 44 + bw, y + ph - 74, bw, 44);
            return v;
        }
        add(10, W - 56, 8, 48, 48);
        bool portrait = H > W * 1.08f;
        float aw = portrait ? std::clamp(W * .20f, 60.f, 82.f) : std::clamp(W * .15f, 96.f, 128.f);
        float ah = portrait ? aw / .715f : aw / 2.17f;
        float gap = 4;
        float top = std::max(72.f, std::min((H - 4 * ah - 3 * gap) * .5f, H - 4 * ah - 3 * gap - 60));
        add(17, W - aw - 10, top, aw, ah);
        add(13, W - aw - 10, top + ah + gap, aw, ah);
        add(14, W - aw - 10, top + 2 * (ah + gap), aw, ah);
        add(21, W - aw - 10, top + 3 * (ah + gap), aw, ah);
        if (live.raid && !live.beasts.empty() && !tool)
            add(22, 12, hudHeaderBottom() + 8, std::min(226.f, W - aw - 36), 58);
        auto h = header();
        bool headerEnergy = W - 56 - h.energyX() >= 180;
        // Anchor playback to the right. Optional actions grow inward.
        const float side=std::min(100.f,(W-178.f)*.5f);
        const float player=W-156.f;
        add(11,player,H-54,56,44);
        add(12,player+56,H-54,88,44);
        float left=player;
        if(live.extra) { left-=side+7;add(15,left,H-54,side,44); }
        if(headerEnergy) add(23,h.energyX(),h.cy-28,174,56);
        else add(23,left-7-side,H-54,side,44);
        if (tool) {
            float y = hudHeaderBottom() + 8;
            add(19, 12, y, 110, 44);
            if (tool == 1 && !live.center)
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
        hoverCard = -1;
        if (live.busy && id != 19 && id != 81 && id != 82 && id != 160 && id != 161)
            return;
        if (live.outcome) {
            if (id == 170 && live.outcome > 0) action = "continuePostgame";
            if (id == 171) back = true;
            return;
        }
        if (live.hiring && id == 160 && hiringPage_ > 0) {
            --hiringPage_;
            return;
        }
        if (live.hiring && id == 161 && hiringPage_ + 1 < hiringPageCount()) {
            ++hiringPage_;
            return;
        }
        // Opening a different sheet invalidates the keyboard target underneath it.
        if (id == 10 || id == 13 || id == 14 || id == 15 || id == 21 || id == 101) {
            liveFocus = 0;
            showFocus = false;
        }
        if (id == 13 || id == 14 || id == 21 || (id == 23 && live.canBless)) {
            pointerAim = false;
            wallStarted = false;
            tool = 0;
            feedback.clear();
        }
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
            if (live.center) {
                cancelPointer();
                page = 6;
                return;
            }
            if (!live.canCenter)
                return;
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
            wallStarted = false;
            pointerAim = false;
            feedback.clear();
            return;
        }
        if (id == 20) {
            if (live.center || !live.canCenter)
                return;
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
        if (id == 21) {
            cancelPointer();
            page = 7;
            return;
        }
        if (id == 22) {
            if (live.beasts.empty())
                return;
            auto next =
                std::find_if(live.beasts.begin(), live.beasts.end(), [](auto &b) { return b.eligible; });
            const auto &target = next == live.beasts.end() ? live.beasts.front() : *next;
            float ox = homeX, oz = homeZ;
            focusCenter(target.x, target.z);
            homeX = ox;
            homeZ = oz;
            return;
        }
        if (id == 23) {
            if (live.canBless && !live.blessings.empty()) {
                tool = 8;
                pointerAim = false;
                showFocus = false;
            } else if (live.canBless)
                feedback = english ? "You need a live crop or a wall" : "Necesitas una planta viva o un muro";
            return;
        }
        if (id == 130) {
            page = 0;
            targetId.clear();
            return;
        }
        if (id == 131) {
            for (const auto &t : live.blessings)
                if (live.canBless && t.eligible && t.id == targetId) {
                    action = "bless";
                    page = 0;
                    return;
                }
            feedback = english ? "Target no longer available" : "Objetivo ya no disponible";
            page = 0;
            return;
        }
        if (id == 100) {
            if (live.canCenter) {
                page = 0;
                tool = 1;
                showFocus = false;
            }
            return;
        }
        if (id == 101) {
            if (live.canWall)
                page = 8;
            return;
        }
        if (id == 102) {
            if (repairAvailable()) {
                page = 0;
                tool = 9;
                pointerAim = false;
                showFocus = false;
                feedback.clear();
            }
            return;
        }
        if (id >= 110 && id < 114) {
            int n = id - 110;
            if (live.unlocked[n] && live.enabled[n] && (n != 0 || live.cooldown <= 0)) {
                tool = 4 + n;
                page = 0;
                pointerAim = false;
                showFocus = false;
            }
            return;
        }
        if (id >= 120 && id < 125) {
            int n = id - 120;
            if (live.canWall && live.capacity[n] > 0) {
                material = n;
                tool = 3;
                wallStarted = false;
                pointerAim = false;
                page = 0;
                showFocus = false;
            }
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
    bool pickGround(float x, float y) { return groundAt(x, y, pointX, pointZ); }
    bool groundAt(float x, float y, float &hitX, float &hitZ) const {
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
                hitX = eye.x + ray.x * hi;
                hitZ = eye.z + ray.z * hi;
                return std::isfinite(hitX) && std::isfinite(hitZ);
            }
            start = t;
        }
        return false;
    }
    const LiveTarget *targetAt(float x, float y, const std::vector<LiveTarget> &targets) const {
        float pitch = std::clamp(camera.pitch, .08f, 1.48f), dist = std::clamp(camera.distance, 2.f, 300.f);
        float sy = std::sin(camera.yaw), cy = std::cos(camera.yaw), sp = std::sin(pitch),
              cp = std::cos(pitch);
        float ex = camera.x + dist * sy * cp, ey = camera.y + dist * sp, ez = camera.z + dist * cy * cp;
        float fx = -sy * cp, fy = -sp, fz = -cy * cp, rx = cy, rz = -sy, ux = -sy * sp, uy = cp,
              uz = -cy * sp;
        float best = 1e30f;
        const LiveTarget *selected = nullptr;
        for (const auto &t : targets) {
            if (!t.eligible || t.id.empty())
                continue;
            float dx = t.x - ex, dy = t.y + std::max(.1f, t.radius) - ey, dz = t.z - ez;
            float depth = dx * fx + dy * fy + dz * fz;
            if (depth <= .1f || depth > 450)
                continue;
            float k = std::tan(20 * pi / 180),
                  px = (.5f + (dx * rx + dz * rz) / (depth * k * (float(width) / height)) * .5f) * width;
            float py = (.5f - (dx * ux + dy * uy + dz * uz) / (depth * k) * .5f) * height;
            float radius = std::max(22.f, t.radius * height / (2 * depth * k)),
                  d = std::hypot(x - px, y - py);
            if (d <= radius && d < best) {
                best = d;
                selected = &t;
            }
        }
        return selected;
    }
    bool pickTarget(float x, float y, const std::vector<LiveTarget> &targets) {
        const auto *selected = targetAt(x, y, targets);
        if (!selected)
            return false;
        targetId = selected->id;
        pointX = selected->x;
        pointZ = selected->z;
        return true;
    }
    bool performPick(float x, float y) {
        if (tool == 9) {
            if (!live.canRepair || !pickTarget(x, y, live.repairs)) return false;
            action = "repair";
            tool = 0;
            pointerAim = false;
            return true;
        }
        if (tool == 8) {
            if (!live.canBless || !pickTarget(x, y, live.blessings))
                return false;
            tool = 0;
            pointerAim = false;
            page = 9;
            liveFocus = 130;
            showFocus = true;
            return true;
        }
        if (tool >= 4 && tool <= 7) {
            int n = tool - 4;
            if (!live.unlocked[n] || !live.enabled[n] || (n == 0 && live.cooldown > 0))
                return false;
            if (n == 0) {
                if (!pickGround(x, y))
                    return false;
                action = "shield";
            } else {
                if (!pickTarget(x, y, n == 3 ? live.beasts : live.crops))
                    return false;
                action = n == 1 ? "growth" : n == 2 ? "multiply" : "attack";
            }
            tool = 0;
            pointerAim = false;
            return true;
        }
        if (!pickGround(x, y))
            return false;
        if (tool == 3) {
            if (!live.canWall || live.capacity[material] <= 0)
                return false;
            if (!wallStarted) {
                startX = pointX;
                startZ = pointZ;
                wallStarted = true;
                return true;
            }
            action = "wall";
            wallStarted = false;
            tool = 0;
            pointerAim = false;
            return true;
        }
        if (tool == 1 && !live.canCenter)
            return false;
        action = tool == 1 ? "center" : "plant";
        tool = 0;
        pointerAim = false;
        return true;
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
                pointerAim = false;
                if (k == SDLK_ESCAPE) {
                    if (live.outcome) { choose(171); return true; }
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
                        choose(19);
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
                    if (tool && !modal() && k == SDLK_RETURN && !showFocus && !live.busy) {
                        feedback.clear();
                        if (!performPick(width * .5f, height * .5f))
                            feedback = english ? "No valid target here" : "No hay objetivo válido aquí";
                    } else if (showFocus) {
                        const auto visible = liveItems();
                        if (std::any_of(visible.begin(), visible.end(),
                                        [&](const HudItem &i) { return i.id == liveFocus; }))
                            choose(liveFocus);
                    } else if (k == SDLK_SPACE && !modal())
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
                if (!modal() && k == SDLK_M) {
                    choose(21);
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
        if (e.type == SDL_EVENT_MOUSE_MOTION)
            hoverCard = active && modal() ? itemAt(x, y) : -1;
        if (active && tool && !modal() &&
            (down || e.type == SDL_EVENT_MOUSE_MOTION || e.type == SDL_EVENT_FINGER_MOTION)) {
            pointerAim = true;
            cursorX = x;
            cursorY = y;
        }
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
                if (tap && itemAt(x, y) < 0 && !live.busy && performPick(x, y)) {
                    feedback.clear();
                } else if (tap && !liveDragged)
                    feedback = english ? "No valid target here" : "No hay objetivo válido aquí";
                return false;
            }
        }
        return active && modal();
    }
    void drawLive(WildUI &ui, bool assetWarning, bool reading) const {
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
        if (live.outcome) {
            const bool won = live.outcome > 0;
            const float w = std::min(W - 16.f, 472.f);
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            paper(ui, (W-w)/2, H/2-101, w, 202, 54, won ? (english ? "Victory" : "Victoria") :
                                                            (english ? "Defeat" : "Derrota"));
            text((english ? "Nights survived  " : "Noches superadas  ") + std::to_string(game->nights),
                 W/2, H/2-13, 19, w-54, 0x431d0eff);
            for (const auto &item : items)
                button(item, item.id == 170 ? (english ? "Keep playing" : "Seguir jugando") :
                                              (english ? "Main menu" : "Menú principal"),
                       item.id == 170, !live.busy);
            return;
        }
        if (page == 9) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            bool plant =
                std::any_of(live.crops.begin(), live.crops.end(), [&](auto &t) { return t.id == targetId; });
            paper(ui, x, y, pw, ph, 54,
                  plant ? (english ? "Bless crop" : "Bendecir cultivo")
                        : (english ? "Bless wall" : "Bendecir muralla"));
            text(plant ? (english ? "Nearby crops gain 20% growth and value"
                                  : "Cultivos próximos +20% de crecimiento y valor")
                       : (english ? "This segment takes 25% less damage"
                                  : "Este tramo recibe un 25% menos de daño"),
                 W / 2, y + 64, 16, pw - 56, 0x431d0eff);
            text(plant ? (english ? "This plant can no longer be harvested"
                                  : "Esta planta ya no se podrá cosechar")
                       : (english ? "Adjacent segments take 10% less damage"
                                  : "Los tramos contiguos reciben un 10% menos"),
                 W / 2, y + 84, 15, pw - 56, 0x431d0eff);
            text(english ? "Spend the full awakening charge?" : "¿Gastar toda la carga de Despertar?", W / 2,
                 y + 113, 16, pw - 56, 0x82310aff);
            for (const auto &i : items)
                if (i.id == 130)
                    button(i, english ? "Cancel" : "Cancelar", true);
                else if (i.id == 131)
                    button(i, english ? "Confirm" : "Confirmar");
            return;
        }
        if (page == 2 || page == 6 || page == 7 || page == 8) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            auto grid = cards();
            paper(ui, grid.x, grid.y, grid.w, grid.h, grid.top,
                  page == 2   ? (english ? "Grow" : "Cultivar")
                  : page == 6 ? (english ? "Build" : "Construir")
                  : page == 7 ? (english ? "Powers" : "Magias")
                              : (english ? "Wall material" : "Material de muro"));
            const char *es[] = {"Mijo", "Girasol", "Sorgo", "Maíz", "Batata", "Algodón", "Yuca", "Plátano"};
            const char *en[] = {"Millet",       "Sunflower", "Sorghum", "Maize",
                                "Sweet potato", "Cotton",    "Cassava", "Banana"};
            const int prices[] = {5, 18, 6, 8, 10, 100, 12, 150};
            const char *spES[] = {"Escudo", "Crecimiento", "Multiplicar", "Ataque"};
            const char *spEN[] = {"Shield", "Growth", "Multiply", "Attack"};
            const char *wallES[] = {"Zarzas", "Madera", "Adobe", "Reforzado", "Piedra"};
            const char *wallEN[] = {"Thorns", "Wood", "Adobe", "Reinforced", "Stone"};
            for (const auto &item : items) {
                int id = item.id;
                if (id == 81) {
                    button(item, english ? "Close" : "Cerrar");
                    continue;
                }
                bool enabled = true;
                std::string icon, label, detail;
                if (id >= 40 && id < 48) {
                    int n = id - 40;
                    icon = "hud-crop" + std::to_string(n);
                    label = english ? en[n] : es[n];
                    detail = std::to_string(prices[n]);
                } else if (id == 100) {
                    icon = "hud-center";
                    label = english ? "Work center" : "Centro";
                    enabled = live.canCenter;
                } else if (id == 101) {
                    icon = "defense-wall0";
                    label = english ? "Walls" : "Murallas";
                    enabled = live.canWall;
                } else if (id == 102) {
                    icon = "hud-center";
                    label = english ? "Repair" : "Reparar";
                    detail = english ? "Choose damaged structure" : "Elige estructura dañada";
                    enabled = repairAvailable();
                } else if (id >= 110 && id < 114) {
                    int n = id - 110;
                    icon = "spell" + std::to_string(n);
                    label = english ? spEN[n] : spES[n];
                    enabled = live.unlocked[n] && live.enabled[n] && (n != 0 || live.cooldown <= 0);
                    if (!live.unlocked[n])
                        detail = english ? "Locked" : "Bloqueado";
                    else if (n == 0 && live.cooldown > 0)
                        detail = std::to_string(int(std::ceil(live.cooldown))) + " s";
                    else if (!enabled)
                        detail = n == 3 ? (english ? "No target" : "Sin objetivo")
                                        : (english ? "Unavailable" : "No disponible");
                    else if (n == 0)
                        detail = english ? "Protect for 20 s" : "Protege 20 s";
                    else if (n == 3)
                        detail = english ? "Knock down" : "Derribar";
                    else
                        detail = n == 1 ? (english ? "Faster growth" : "Acelerar cultivo")
                                        : (english ? "More produce" : "Más cosecha");
                } else if (id >= 120 && id < 125) {
                    int n = id - 120;
                    icon = "defense-wall" + std::to_string(n);
                    label = english ? wallEN[n] : wallES[n];
                    detail = std::to_string(live.cost[n]) + (english ? " gold · max " : " oro · máx. ") +
                             std::to_string(live.capacity[n]);
                    enabled = live.canWall && live.capacity[n] > 0;
                }
                choice(ui, item, icon, label, detail, enabled, id >= 40 && id < 48);
            }
            return;
        }
        if ((live.hiring || page == 3) && page != 4) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            auto grid = cards(true);
            paper(ui, grid.x, grid.y, grid.w, grid.h, grid.top,
                  live.hiring ? (english ? "Hire your team" : "Contrata tu equipo")
                              : (english ? "Additional staff" : "Ampliar el equipo"));
            const char *es[] = {"Hombre joven", "Mujer joven", "Hombre mayor", "Mujer mayor"};
            const char *en[] = {"Young man", "Young woman", "Older man", "Older woman"};
            const int wage[] = {live.youngWage, live.youngWage, live.olderWage, live.olderWage};
            for (int i = 0; i < 4; i++) {
                auto t = grid.tile(i);
                float mid = t.x + t.w / 2, art = std::min({132.f, t.w * .76f, t.h * .48f, t.h - 115});
                if (compactHiring()) {
                    ui.sprite(crew[i] ? "primary" : "button", t.x, t.y, t.w, t.h);
                    text(english ? en[i] : es[i], mid, t.y + 14, 12, t.w - 16);
                    text(std::to_string(crew[i]), mid, t.y + t.h - 30, 15, std::max(1.f, t.w - 100));
                    text(std::to_string(wage[i]) + "/d", mid, t.y + t.h - 13, 11, std::max(1.f, t.w - 100),
                         0xffd675ff);
                    continue;
                }
                if (t.h < 150) {
                    ui.sprite(crew[i] ? "primary" : "button", t.x, t.y, t.w, t.h);
                    float d = std::min(54.f, t.h - 59);
                    if (d >= 38) {
                        ui.sprite("hud-portrait" + std::to_string(i), t.x + 7, t.y + (t.h - 52 - d) / 2, d,
                                  d);
                        mid += d * .5f;
                    } else
                        d = 0;
                    text(english ? en[i] : es[i], mid, t.y + (t.h - 52) * .37f, 14, t.w - d - 28);
                    text(std::to_string(wage[i]) + (english ? " / day" : " / día"), mid,
                         t.y + (t.h - 52) * .76f, 12, t.w - d - 28, 0xffd675ff);
                    text(std::to_string(crew[i]), t.x + t.w / 2, t.y + t.h - 27, 16, t.w - 100);
                    continue;
                }
                ui.sprite(crew[i] ? "crew-chosen" : "crew-card", t.x, t.y, t.w, t.h);
                float base = t.y + t.h - 54;
                ui.sprite("hud-portrait" + std::to_string(i), mid - art / 2,
                          t.y + (t.h - 102 - art) * .5f + 3, art, art);
                text(english ? en[i] : es[i], mid, base - 36, 17, t.w - 12);
                text(std::to_string(wage[i]) + (english ? " / day" : " / día"), mid, base - 15, 15, t.w - 12,
                     0xffd675ff);
                text(std::to_string(crew[i]), mid, base + 22, 19, std::max(1.f, t.w - 100));
            }
            if (live.hiring && !hiringLines_.empty()) {
                const auto last = grid.tile(3);
                const bool compact = compactHiring();
                const float y = last.y + last.h + (compact ? 0.f : 3.f);
                const float f = H < 450 ? 13.f : 14.f;
                constexpr std::size_t perPage = 2;
                const auto line = hiringPage_ * perPage;
                const auto count = pageHiring() ? perPage : hiringLines_.size();
                const float start = compact        ? y + (pageHiring() ? 9.f : count == 1 ? 22.f : 15.f)
                                    : pageHiring() ? y + 9
                                                   : y + 12;
                const float step = compact ? 14.f : pageHiring() ? 16.f : 17.f;
                for (std::size_t n = 0; n < count && line + n < hiringLines_.size(); ++n)
                    text(hiringLines_[line + n], W / 2, start + float(n) * step, f,
                         grid.w - 2 * grid.pad - (compact ? 104.f : 12.f), 0x451e0fff);
                if (hiringPageCount() > 1) {
                    text(std::to_string(hiringPage_ + 1) + " / " + std::to_string(hiringPageCount()), W / 2,
                         y + (compact ? 37.f : 53.f), compact ? 11.f : 13.f, 70, 0x451e0fff);
                    for (const auto &i : items)
                        if (i.id == 160 || i.id == 161)
                            button(i, i.id == 160 ? "<" : ">", false,
                                   i.id == 160 ? hiringPage_ > 0 : hiringPage_ + 1 < hiringPageCount());
                }
            }
            float footer = grid.footer();
            const bool compactNotice = compactHiring();
            const float available = grid.w - 2 * grid.pad;
            text((english ? "Cost " : "Coste ") + std::to_string(hireCost()) + "  ·  " +
                     (english ? "Balance " : "Saldo ") + std::to_string(game->money),
                 W / 2, footer - 14, compactHiring() ? 13.f : 16.f, available,
                 hireCost() > game->money ? 0x9c2012ff : 0x451e0fff);
            int count = 0;
            for (int n : crew)
                count += n;
            for (const auto &i : items) {
                if ((i.id >= 60 && i.id < 64) || (i.id >= 70 && i.id < 74)) {
                    auto r = i.r;
                    ui.sprite(i.id >= 70 ? "sheet-plus" : "sheet-minus", r.x, r.y, r.w, r.h);
                    if (showFocus && liveFocus == i.id)
                        ui.sprite("focus", r.x, r.y, r.w, r.h);
                } else if (i.id == 80)
                    button(i, english ? "Confirm" : "Confirmar", true, count > 0);
                else if (i.id == 81)
                    button(i, english ? "Cancel" : "Cancelar");
                else if (i.id == 84)
                    button(i, english ? "Back" : "Volver");
            }
            if (!live.message.empty())
                text(live.message, W/2, compactNotice ? footer-29 : footer-33,
                     compactNotice ? 12.f : 14.f, available, 0x762710ff);
            return;
        }
        if (page == 4) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 16, 430.f), ph = std::min(H - 16, 210.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            paper(ui, x, y, pw, ph, 58, english ? "Return to menu?" : "¿Volver al menú?");
            text(english ? "Unsaved progress will be lost." : "Se perderá el progreso no guardado.", W / 2,
                 y + 93, 16, pw - 56, 0x431d0eff);
            for (const auto &i : items)
                if (i.id == 82)
                    button(i, english ? "Cancel" : "Cancelar", true);
                else if (i.id == 83)
                    button(i, english ? "Return" : "Volver");
            return;
        }
        if (page == 1) {
            ui.sprite("white", 0, 0, W, H, 0x100b09b8);
            float pw = std::min(W - 16, 410.f), ph = std::min(H - 16, 300.f), x = (W - pw) / 2,
                  y = (H - ph) / 2;
            paper(ui, x, y, pw, ph, 57, english ? "Menu" : "Menú");
            for (const auto &i : items) {
                if (i.id == 16)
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
        auto layout = header();
        const auto [clockW, moneyW, cy] = layout;
        float clockH = clockW * 283 / 564, plateH = moneyW * 190 / 376;
        float cx = 10, mx = layout.moneyX(), dx = layout.daysX();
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
        for (const auto &i : items) {
            auto r = i.r;
            if (i.id == 10) {
                ui.sprite("hud-menu", r.x, r.y, r.w, r.h);
                if (showFocus && liveFocus == i.id)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 13 || i.id == 14 || i.id == 17 || i.id == 21) {
                std::string key = i.id == 13 ? "build" : i.id == 14 ? "grow" : i.id == 21 ? "magic" : "home";
                ui.sprite("hud-" + key + (portrait ? "-portrait" : "-landscape"), r.x, r.y, r.w, r.h);
                const char *s = i.id == 21   ? (english ? "Powers" : "Magias")
                                : i.id == 13 ? (english ? "Build" : "Construir")
                                : i.id == 14 ? (english ? "Grow" : "Cultivar")
                                             : (english ? "Back" : "Volver");
                text(s, r.x + r.w * (portrait ? .5f : .65f), r.y + r.h * (portrait ? .72f : .55f),
                     portrait ? 14 : 15, r.w * (portrait ? .86f : i.id == 21 ? .58f : .48f));
                if (showFocus && liveFocus == i.id)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 11 || i.id == 12) {
                if (i.id == 11) {
                    ui.sprite("player", r.x, r.y - 4, 144, 54);
                    ui.sprite(live.paused ? "play-icon" : "pause-icon", r.x + 7, r.y, 44, 44);
                } else {
                    ui.sprite("forward-icon", r.x + 11, r.y + 11, 24, 22);
                    text(std::to_string(live.speed) + "x", r.x + 55, r.y + 22, 19, 35);
                }
                if (showFocus && liveFocus == i.id)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 15)
                button(i, english ? "Hire" : "Contratar", false, live.extra);
            else if (i.id == 19)
                button(i, english ? "Cancel" : "Cancelar");
            else if (i.id == 20)
                button(i, english ? "Recommended site" : "Lugar recomendado");
            else if (i.id == 22) {
                ui.sprite("notice", r.x, r.y, r.w, r.h);
                ui.sprite("hud-raid", r.x + 8, r.y + 7, 39, 42);
                ui.text((english ? "Raid · " : "Incursión · ") + std::to_string(live.beasts.size()), r.x + 53,
                        r.y + 18, 16, r.w - 66, 0x972d13ff, false, true);
                ui.text(english ? "Focus on threat" : "Ver amenaza", r.x + 53, r.y + 38, 14, r.w - 66,
                        0x3c2114ff, false, true);
                if (showFocus && liveFocus == 22)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 23 && r.w > 100) {
                ui.sprite(live.canBless ? "energy-ready" : "energy-base", r.x, r.y, r.w, r.h);
                ui.sprite("hud-energy", r.x + 1, cy - 22, 52, 45);
                ui.sprite("energy-fill", r.x + 54, cy - 1, 108.f * live.energy / 100.f, 15);
                text(english ? "Awakening" : "Despertar", r.x + 108, cy - 12, 14, 104, 0xffdb94ff);
                text(std::to_string(live.energy) + " / 100", r.x + 108, cy + 6.5f, 13, 104);
                if (showFocus && liveFocus == 23)
                    ui.sprite("focus", r.x, r.y, r.w, r.h);
            } else if (i.id == 23)
                button(i, (english ? "Awaken " : "Despertar ") + std::to_string(live.energy), live.canBless,
                       live.canBless);
        }
        if (tool && !modal() && !pointerAim) {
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
        if (assetWarning && message.empty() && !tool)
            message = english ? "Model unavailable. Retrying..." : "Falta un modelo. Reintentando...";
        const bool placementHint = message.empty() && tool;
        if (placementHint)
            message = tool == 1   ? (english ? "Tap the ground to build" : "Pulsa el suelo para construir")
                      : tool == 2 ? (english ? "Tap the ground to plant" : "Pulsa el suelo para sembrar")
                      : tool == 3
                          ? (wallStarted ? (english ? "Choose wall end" : "Elige el final del muro")
                                         : (english ? "Choose wall start" : "Elige el inicio del muro"))
                      : tool == 4 ? (english ? "Choose shield location" : "Elige el lugar del escudo")
                      : tool == 7 ? (english ? "Choose a beast" : "Elige una bestia")
                      : tool == 8 ? (english ? "Choose a blessing target" : "Elige objetivo de bendición")
                      : tool == 9 ? (english ? "Choose a damaged structure" : "Elige una estructura dañada")
                                  : (english ? "Choose a crop" : "Elige un cultivo");
        bool raidButton = !tool && live.raid && !live.beasts.empty();
        if (message.empty() && !tool && live.raid && !raidButton)
            message = english ? "Raid in progress" : "Incursión en curso";
        if (!reading && message.empty() && !tool && !live.center)
            message = english ? "Build a center near the village" : "Construye un centro cerca del poblado";
        if (!reading && message.empty() && !tool && live.center && game->plants == 0 && game->time < 300)
            message = english ? "Choose a crop and plant it" : "Elige un cultivo y siembra en el terreno";
        if (!message.empty()) {
            float w = std::min(350.f, W - std::min(130.f, W * .26f) - 30), y = hudHeaderBottom() + 8 +
                                                                               (tool         ? 52.f
                                                                                : raidButton ? 64.f
                                                                                             : 0.f);
            const bool saved = live.saveConfirmation && !live.message.empty();
            if (placementHint || saved) {
                w = std::min(w, saved ? (english ? 224.f : 266.f) : 304.f);
                ui.sprite("panel", 12, y, w, 39);
                text(message, 12 + w / 2, y + 19.5f, 15, w - 38, 0xffedc6ff);
            } else {
                ui.sprite("notice", 12, y, w, 46);
                text(message, 12 + w / 2, y + 22, 15, w - 22, 0x361b11ff);
            }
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
};
