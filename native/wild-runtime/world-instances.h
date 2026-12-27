#pragma once
#include "world-composition.h"
#include "world-sun.h"
#include "world-shadow-policy.h"

namespace wild::render {
inline bool sameItem(const WorldItem &a, const WorldItem &b) {
    return a.mesh == b.mesh && a.x == b.x && a.y == b.y && a.z == b.z && a.scale == b.scale &&
           a.yaw == b.yaw && a.radius == b.radius && a.scaleX == b.scaleX;
}
inline bool sameStructures(const std::vector<WorldItem> &a, const std::vector<WorldItem> &b) {
    auto structural = [](const WorldItem &v) { return staticCaster(v.mesh); };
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
    if (items.size() > 200000) return false;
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

// One staging set per placement plan. prepareItems validates each row before
// emission. Keep slot capacities across updates and preserve order within a mesh.
class GroupedInstances {
    std::vector<std::vector<WorldInstance>> slots_;
    size_t count_ = 0;

  public:
    void reset(size_t slots) {
        slots_.resize(slots);
        for (auto &slot : slots_) slot.clear();
        count_ = 0;
    }
    bool add(size_t slot, const WorldInstance &row) {
        if (slot >= slots_.size()) return false;
        slots_[slot].push_back(row);
        ++count_;
        return true;
    }
    size_t size() const { return count_; }
    bool same(const GroupedInstances &other) const {
        if (size() != other.size() || slots_.size() != other.slots_.size()) return false;
        auto sameRow = [](const WorldInstance &a, const WorldInstance &b) {
            // Pulse tags belong to the visible frame, not the placement.
            return a.x == b.x && a.y == b.y && a.z == b.z && a.scale == b.scale &&
                   a.yaw == b.yaw && a.radius == b.radius && a.scaleX == b.scaleX;
        };
        for (size_t i = 0; i < slots_.size(); ++i) {
            const auto &a = slots_[i], &b = other.slots_[i];
            if (a.size() != b.size() || !std::equal(a.begin(), a.end(), b.begin(), sameRow)) return false;
        }
        return true;
    }
    template <size_t N>
    bool page(size_t meshes, std::vector<WorldInstance> &out, std::array<unsigned, N> &counts) const {
        return meshes == slots_.size() && instancePage(slots_, 0, meshes, out, counts);
    }
    // A partition may also contain immutable scenery. Exchange the dynamic
    // vectors directly whenever the mesh has no fixed prefix.
    template <class Mesh>
    void publish(std::vector<std::vector<WorldInstance>> &groups, const std::vector<Mesh> &meshes) {
        for (size_t i = 0; i < slots_.size(); ++i) {
            auto &rows = groups[i];
            if (!meshes[i].fixed) {
                rows.swap(slots_[i]);
            } else {
                rows.resize(meshes[i].fixed);
                rows.insert(rows.end(), slots_[i].begin(), slots_[i].end());
            }
        }
        reset(slots_.size());
    }
    bool refreshTags(const std::vector<std::string> &names, const CropPulses &pulses, bool &tagged) {
        bool changed = false;
        tagged = false;
        for (size_t i = 0; i < slots_.size(); ++i) {
            if (slots_[i].empty()) continue;
            const bool affected = pulses.affects(names[i]);
            for (auto &row : slots_[i]) {
                const float tag = affected ? pulses.tag(row.x, row.z) : 0.f;
                changed |= row.pad != tag;
                row.pad = tag;
                tagged |= tag != 0;
            }
        }
        return changed;
    }
};
} // namespace wild::render
