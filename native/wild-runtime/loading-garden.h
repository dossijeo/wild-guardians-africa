#pragma once
#include "garden-frame.h"
#include "wild-ui.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <vector>

class LoadingGarden {
    struct V {
        double x, y, z;
    };
    struct Candidate {
        double x, z, d;
    };
    struct Rect {
        float x, y, w, h;
        bool has(float a, float b) const { return a >= x && b >= y && a < x + w && b < y + h; }
    };
    static constexpr double pi = 3.14159265358979323846;
    int width = 1280, height = 720;
    bool english = false, reduced = false, readyState = false, stopping = false, held = false, touch = false,
         blocked = false;
    int heldKind = 0;
    SDL_FingerID fingerId = 0;
    bool heldTouch = false;
    float downX = 0, downY = 0;
    double blockedUntil = 0, elapsed = 0, progress = 0, phase = 0, speed = 1, quiet = 0, rampElapsed = 0,
           rampDuration = 0, rampFrom = 0, rampTo = 0;
    std::vector<GardenPlant> plants;
    std::vector<double> born;
    static V sub(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
    static V add(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
    static V mul(V a, double b) { return {a.x * b, a.y * b, a.z * b}; }
    static double dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
    static V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
    static V norm(V a) { return mul(a, 1 / std::sqrt(dot(a, a))); }
    static double smooth(double x) { return x * x * (3 - 2 * x); }
    static double integral(double x) { return x * x * x - .5 * x * x * x * x; }
    static void camera(double aspect, double angle, V &eye, V &right, V &up, V &forward) {
        double d = aspect < .8 ? 1.65 : 1, h = aspect < .8 ? 1.45 : 1, c = std::cos(angle),
               s = std::sin(angle);
        eye = {(4.8 * c + 6.4 * s) * d, 3.1 * h, (6.4 * c - 4.8 * s) * d};
        forward = norm(sub({0, 1.15, 0}, eye));
        right = norm(cross(forward, {0, 1, 0}));
        up = cross(right, forward);
    }
    double angle() const { return (10 * pi / 180) * std::sin(phase); }
    static bool valid(double x, double z) {
        if (std::hypot(x, z) > 4.3)
            return false;
        for (int view = 0; view < 2; ++view)
            for (int i = -1; i <= 1; ++i) {
                double aspect = view == 0 ? 1280. / 720 : 390. / 844, bottom = view == 0 ? -.48 : -.65;
                V eye, right, up, f;
                camera(aspect, i * 10 * pi / 180, eye, right, up, f);
                for (double dx : {-.55, .55})
                    for (double dz : {-.55, .55})
                        for (double y : {.09, 2.7}) {
                            V v = sub({x + dx, y, z + dz}, eye);
                            double depth = dot(v, f);
                            if (depth <= 0)
                                return false;
                            double nx = dot(v, right) / (depth * std::tan(20 * pi / 180) * aspect),
                                   ny = dot(v, up) / (depth * std::tan(20 * pi / 180));
                            if (std::abs(nx) > .92 || ny > .86 || ny < bottom)
                                return false;
                        }
            }
        return true;
    }
    bool freeAt(double x, double z, double spacing = 1.5) const {
        if (!valid(x, z))
            return false;
        for (const auto &p : plants)
            if (std::hypot(x - p.x, z - p.z) < spacing)
                return false;
        return true;
    }
    bool plantNearby(double x, double z) {
        if (readyState || plants.size() >= 18)
            return false;
        double bestX = x, bestZ = z, spacing = 1.5;
        if (!freeAt(x, z)) {
            std::vector<Candidate> c;
            auto addCandidate = [&](double a, double b) {
                double d = std::hypot(a - x, b - z);
                if (d > 0 && d <= 1.6)
                    c.push_back({a, b, d});
            };
            constexpr double r = 1.500001;
            for (const auto &p : plants)
                if (std::hypot(p.x - x, p.z - z) <= 1.6 + r) {
                    double a = std::atan2(z - p.z, x - p.x);
                    addCandidate(p.x + r * std::cos(a), p.z + r * std::sin(a));
                }
            for (size_t i = 0; i < plants.size(); ++i)
                for (size_t j = i + 1; j < plants.size(); ++j) {
                    auto a = plants[i], b = plants[j];
                    double dx = b.x - a.x, dz = b.z - a.z, d = std::hypot(dx, dz);
                    if (d == 0 || d > 2 * r)
                        continue;
                    double h = std::sqrt(std::max(0., r * r - d * d / 4)), mx = (a.x + b.x) / 2,
                           mz = (a.z + b.z) / 2;
                    addCandidate(mx - dz / d * h, mz + dx / d * h);
                    addCandidate(mx + dz / d * h, mz - dx / d * h);
                }
            double d = std::hypot(x, z);
            if (d > 0)
                addCandidate(x / d * 4.3, z / d * 4.3);
            for (int ring = 1; ring <= 8; ++ring)
                for (int a = 0; a < 32; ++a) {
                    double t = a * pi / 16, dist = 1.6 * ring / 8;
                    addCandidate(x + std::cos(t) * dist, z + std::sin(t) * dist);
                }
            std::stable_sort(c.begin(), c.end(),
                             [](const Candidate &a, const Candidate &b) { return a.d < b.d; });
            auto it = std::find_if(c.begin(), c.end(), [&](const Candidate &p) { return freeAt(p.x, p.z); });
            if (it == c.end()) {
                // A tap near the horizon can project far behind the garden.
                // Search the rest of the patch before reporting it full.
                // A fully grown plant occupies 1.1 m. Keep some clearance
                // even when the preferred 1.5 m spacing no longer fits.
                spacing = 1.16;
                double nearest = 1e30;
                Candidate fallback{};
                for (int i = -34; i <= 34; ++i)
                    for (int j = -34; j <= 34; ++j) {
                        const double a = i / 8., b = j / 8.;
                        const double distance = (x-a)*(x-a) + (z-b)*(z-b);
                        if (distance < nearest && freeAt(a,b,spacing)) {
                            nearest = distance;
                            fallback = {a,b,distance};
                        }
                    }
                if (nearest == 1e30) return false;
                c.push_back(fallback);
                it = c.end()-1;
            }
            double lo = 0, hi = 1;
            for (int i = 0; i < 12; ++i) {
                double m = (lo + hi) / 2;
                if (freeAt(x + (it->x - x) * m, z + (it->z - z) * m, spacing))
                    hi = m;
                else
                    lo = m;
            }
            bestX = x + (it->x - x) * hi;
            bestZ = z + (it->z - z) * hi;
        }
        plants.push_back({float(bestX), float(bestZ), float(plants.size() * 2.399963229728653), 0});
        born.push_back(elapsed);
        return true;
    }
    bool plantAt(float x, float y) {
        double aspect = double(width) / height;
        V eye, right, up, f;
        camera(aspect, angle(), eye, right, up, f);
        double nx = 2 * x / width - 1, ny = 1 - 2 * y / height, t = std::tan(20 * pi / 180);
        V ray = norm(add(f, add(mul(right, nx * t * aspect), mul(up, ny * t))));
        if (ray.y >= -1e-5)
            return false;
        double distance = (.09 - eye.y) / ray.y;
        if (distance < 0)
            return false;
        V p = add(eye, mul(ray, distance));
        return plantNearby(p.x, p.z);
    }
    Rect cancelRect() const {
        bool small = height < 480 || height >= width;
        return {12, 12, small ? 126.f : 150.f, small ? 48.f : 56.f};
    }
    Rect proceedRect() const {
        auto r = cancelRect();
        r.x = width - 12 - r.w;
        return r;
    }
    bool canProceed() const { return !readyState && progress >= .99 - 1e-7; }
    void begin(float x, float y) {
        held = true;
        downX = x;
        downY = y;
        heldKind = cancelRect().has(x, y) ? 1 : canProceed() && proceedRect().has(x, y) ? 2 : 3;
        speed = 0;
        rampDuration = 0;
        quiet = 0;
    }
    bool end(float x, float y) {
        if (!held)
            return false;
        held = false;
        quiet = readyState ? 0 : 1.5;
        int kind = heldKind;
        heldKind = 0;
        if (kind == 1) {
            if (cancelRect().has(x, y))
                cancelled = true;
            return false;
        }
        if (kind == 2) {
            if (canProceed() && proceedRect().has(x, y))
                proceed = true;
            return false;
        }
        if (std::hypot(x - downX, y - downY) >= 12 || readyState)
            return false;
        if (y < height * .32f) return false;
        bool ok = plantAt(x, y);
        blocked = !ok;
        blockedUntil = elapsed + 1.25;
        return ok;
    }

  public:
    bool cancelled = false, proceed = false;
    void reset(bool en, bool reduce, bool touchScreen = false) {
        english = en;
        reduced = reduce;
        readyState = false;
        stopping = false;
        held = false;
        heldKind = 0;
        touch = touchScreen;
        blocked = false;
        cancelled = false;
        proceed = false;
        elapsed = progress = phase = quiet = rampElapsed = rampDuration = rampFrom = rampTo = 0;
        speed = reduce ? 0 : 1;
        plants.clear();
        born.clear();
        const float initial[][2] = {{-.96f, 1.22f}, {-1.18f, -.74f}, {1.f, .5f}, {.81f, -1.42f}};
        for (const auto &p : initial) {
            plants.push_back({p[0], p[1], float(plants.size() * 2.399963229728653), 0});
            born.push_back(-1);
        }
    }
    void resize(int w, int h) {
        width = std::max(1, w);
        height = std::max(1, h);
    }
    bool event(const SDL_Event &e) {
        if (e.type == SDL_EVENT_WINDOW_FOCUS_LOST) {
            held = false;
            quiet = readyState ? 0 : 1.5;
            return false;
        }
        if (e.type == SDL_EVENT_KEY_DOWN && !e.key.repeat) {
            if (e.key.key == SDLK_ESCAPE)
                cancelled = true;
            else if ((e.key.key == SDLK_RETURN || e.key.key == SDLK_SPACE) && canProceed())
                proceed = true;
            return false;
        }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN && e.button.button == SDL_BUTTON_LEFT && !held) {
            touch = false;
            heldTouch = false;
            begin(e.button.x, e.button.y);
        } else if (e.type == SDL_EVENT_MOUSE_BUTTON_UP && e.button.button == SDL_BUTTON_LEFT && !heldTouch)
            return end(e.button.x, e.button.y);
        else if (e.type == SDL_EVENT_FINGER_DOWN && !held) {
            touch = true;
            heldTouch = true;
            fingerId = e.tfinger.fingerID;
            begin(e.tfinger.x * width, e.tfinger.y * height);
        } else if (e.type == SDL_EVENT_FINGER_UP && heldTouch && e.tfinger.fingerID == fingerId)
            return end(e.tfinger.x * width, e.tfinger.y * height);
        else if (e.type == SDL_EVENT_FINGER_CANCELED && heldTouch && e.tfinger.fingerID == fingerId) {
            held = false;
            quiet = readyState ? 0 : 1.5;
        }
        return false;
    }
    void update(float dt, float target, bool ready) {
        if (!std::isfinite(dt) || dt < 0 || !std::isfinite(target))
            return;
        elapsed += dt;
        if (elapsed >= blockedUntil)
            blocked = false;
        readyState = readyState || ready;
        double goal = std::max(progress, std::min(readyState ? 1. : .99, std::max(0., double(target))));
        if (readyState)
            goal = 1;
        progress = std::min(goal, progress + dt / .35);
        for (size_t i = 0; i < plants.size(); ++i) {
            double age = std::clamp(elapsed - born[i], 0., 1.);
            plants[i].growth = float(progress * smooth(age));
        }
        double rem = std::min(double(dt), .1);
        if (held || reduced)
            return;
        if (readyState && !stopping) {
            stopping = true;
            rampFrom = speed;
            rampTo = 0;
            rampDuration = speed > 0 ? .35 : 0;
            rampElapsed = 0;
            quiet = 0;
        }
        while (rem > 0) {
            if (quiet > 0) {
                double n = std::min(rem, quiet);
                quiet -= n;
                rem -= n;
                if (rem <= 0)
                    break;
            }
            if (!rampDuration && speed == 0 && !readyState) {
                rampFrom = 0;
                rampTo = 1;
                rampDuration = .7;
                rampElapsed = 0;
            }
            double advance = rem * speed;
            if (rampDuration) {
                double slice = std::min(rem, rampDuration - rampElapsed), u0 = rampElapsed / rampDuration;
                rampElapsed += slice;
                double u1 = std::min(1., rampElapsed / rampDuration);
                advance =
                    rampFrom * slice + (rampTo - rampFrom) * rampDuration * (integral(u1) - integral(u0));
                speed = rampFrom + (rampTo - rampFrom) * smooth(u1);
                rem -= slice;
                if (u1 >= 1) {
                    speed = rampTo;
                    rampDuration = 0;
                }
            } else
                rem = 0;
            phase = std::fmod(phase + (2 * pi / 20) * advance, 2 * pi);
        }
    }
    bool interacting() const { return held; }
    bool mature() const {
        if (!readyState || progress < 1 || held || (!reduced && (!stopping || speed > 0 || rampDuration > 0)))
            return false;
        for (const auto &p : plants)
            if (p.growth < 1)
                return false;
        return true;
    }
    GardenFrame frame() const {
        GardenFrame f;
        f.plants = plants;
        f.elapsed = float(elapsed);
        f.angle = float(angle());
        f.reduced = reduced;
        return f;
    }
    template<class UI> void draw(UI &ui, float night) const {
        (void)night;
        bool shortView = height < 480, portrait = height >= width;
        float w = std::min({760.f, float(width - 20), portrait ? float(width) : std::max(374.f, width * .55f),
                            height * 1.24f});
        w = std::max(1.f, w);
        float h = w / 3, x = (width - w) / 2, y = height - h - (shortView ? 4 : 8),
              track = std::max(4.f, h * .027f);
        ui.sprite("loading-garden", x, y, w, h);
        const bool prepared = canProceed() || readyState;
        ui.text(english ? (prepared       ? "Everything is ready"
                           : progress > 0 ? "Growing maize..."
                                          : "Preparing your game...")
                        : (prepared       ? "Todo está listo"
                           : progress > 0 ? "Cultivando maíz..."
                                          : "Preparando la partida..."),
                x + w * .5f, y + h * .535f, h * .108f, w * .48f, 0xfff4d2ff, true);
        char percent[16];
        std::snprintf(percent, sizeof(percent), "%d %%",
                      prepared ? 100 : int(std::floor(progress * 100 + 1e-7)));
        ui.text(percent, x + w * .818f, y + h * .535f, h * .108f, w * .142f, 0xffdb82ff, true);
        ui.sprite("white", x + w * .111f, y + h * .647f - 1, w * .778f, track + 2, 0x542d18ff);
        ui.sprite("white", x + w * .111f + 1, y + h * .647f,
                  std::max(0.f, (w * .778f - 2) * (prepared ? 1.f : float(progress))), track, 0xe5bd59ff);
        if (!readyState) {
            const char *hint =
                blocked
                    ? (english ? "There is no room for another plant here" : "Aquí no cabe otra planta")
                    : (english ? (touch ? "Tap the soil to plant more maize" : "Click the soil to sow maize")
                               : (touch ? "Toca la tierra para plantar más maíz"
                                        : "Haz clic en la tierra para sembrar"));
            ui.text(hint, x + w * .5f, y + h * .845f, h * .11f, w * .56f, 0x33200fff);
        } else
            ui.text(english ? "Opening campaign..." : "Abriendo la partida...", x + w * .5f, y + h * .845f,
                    h * .105f, w * .56f, 0x33200fff);
        auto button = [&](Rect r, const char *label) {
            ui.sprite("loading-frame", r.x, r.y, r.w, r.h);
            ui.text(label, r.x + r.w / 2, r.y + r.h * .485f, r.h * .31f, r.w * .70f, 0xfff4d2ff, true);
        };
        button(cancelRect(), english ? "Cancel" : "Cancelar");
        if (canProceed())
            button(proceedRect(), english ? "Continue" : "Continuar");
    }
};
