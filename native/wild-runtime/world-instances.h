#pragma once
#include "world-composition.h"
#include "world-sun.h"

namespace wild::render {
inline bool sameItem(const WorldItem &a, const WorldItem &b) {
    return a.mesh == b.mesh && a.x == b.x && a.y == b.y && a.z == b.z && a.scale == b.scale &&
           a.yaw == b.yaw && a.radius == b.radius && a.scaleX == b.scaleX;
}
inline bool sameStructures(const std::vector<WorldItem> &a, const std::vector<WorldItem> &b) {
    auto structural = [](const WorldItem &v) {
        return v.mesh.rfind("unit:", 0) == 0 || v.mesh.rfind("house:", 0) == 0 ||
               v.mesh.rfind("wall:", 0) == 0;
    };
    auto x = a.begin(), y = b.begin();
    for (;;) {
        x = std::find_if(x, a.end(), structural);
        y = std::find_if(y, b.end(), structural);
        if (x == a.end() || y == b.end()) return x == a.end() && y == b.end();
        if (!sameItem(*x++, *y++)) return false;
    }
}

template<class Emit>
bool prepareItems(const std::vector<WorldItem> &items, float *lamps, Emit emit) {
    std::fill_n(lamps, 48, 0.f);
    int lamp = 0;
    for (const auto &item : items) {
        if (!std::isfinite(item.x) || !std::isfinite(item.y) || !std::isfinite(item.z) ||
            !std::isfinite(item.scale) || item.scale <= 0 || !std::isfinite(item.yaw) ||
            !std::isfinite(item.radius) || item.radius < 0 || !std::isfinite(item.scaleX) || item.scaleX <= 0)
            return false;
        if (!emit(item.mesh, WorldInstance{item.x, item.y, item.z, item.scale, item.yaw, item.radius, item.scaleX, 0}))
            return false;
        sun::addEntrance(item, lamps, lamp);
    }
    return true;
}

// Four most recent agricultural waves. The publication outlives this frame.
class CropPulses {
    const WorldEffect *pulses[4]{};
    size_t count = 0;
  public:
    explicit CropPulses(const std::vector<WorldEffect> &effects) {
        for (const auto &e : effects)
            if ((e.kind == "growth" || e.kind == "multiply") && e.age >= 0 && e.age < 1.75f &&
                e.radius > 0 && e.age < e.duration) {
                if (count < 4) pulses[count++] = &e;
                else {
                    auto oldest = std::max_element(pulses, pulses+4, [](auto a, auto b){return a->age < b->age;});
                    if (e.age < (*oldest)->age) *oldest = &e;
                }
            }
    }
    bool active() const { return count != 0; }
    bool affects(const std::string &mesh) const { return active() && mesh.rfind("crop:", 0) == 0; }
    float tag(float x, float z) const {
        for (size_t i = 0; i < count; ++i) {
            const auto *pulse = pulses[i];
            const float distance = std::hypot(x - pulse->x, z - pulse->z);
            if (distance > pulse->radius) continue;
            const float t = (pulse->age - .28f - .42f * distance / pulse->radius) / .95f;
            if (t <= 0 || t >= 1) return 0;
            const float wave = std::sin(3.14159265f * t);
            // Negative instance tags: Grow [-1,0), Multiply [-3,-2).
            return pulse->kind == "growth" ? -wave : -2.f-wave;
        }
        return 0;
    }
};
} // namespace wild::render
