#pragma once
#include "world-composition.h"
#include "world-sun.h"
#include "world-shadow-policy.h"
#include "crop-pose.h"

namespace wild::render {
// Compare the stable botanical pose separately from transient spell pulses.
template<class Row>
inline bool samePlacementRow(const Row &a, const Row &b) {
    return a.x == b.x && a.y == b.y && a.z == b.z && a.scale == b.scale &&
           a.yaw == b.yaw && a.radius == b.radius && a.scaleX == b.scaleX;
}

enum class PlacementChange { none, crops, structures };

// Lamps and scene consumers use publication order, even when grouping by
// mesh produces identical GPU pages. Only static casters affect the sun.
inline PlacementChange placementChange(const std::vector<WorldItem> &a, const std::vector<WorldItem> &b) {
    auto same = [](const WorldItem &x, const WorldItem &y) {
        return x.mesh == y.mesh && x.cropPose == y.cropPose && samePlacementRow(x, y);
    };
    auto [x, y] = std::mismatch(a.begin(), a.end(), b.begin(), b.end(), same);
    if (x == a.end() && y == b.end()) return PlacementChange::none;
    auto structural = [](const WorldItem &v) { return staticCaster(v.mesh); };
    for (;;) {
        x = std::find_if(x, a.end(), structural);
        y = std::find_if(y, b.end(), structural);
        if (x == a.end() && y == b.end()) return PlacementChange::crops;
        if (x == a.end() || y == b.end() || !same(*x++, *y++)) return PlacementChange::structures;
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
        // Keep contact and placement scales unchanged. The shader deforms
        // the sprout above the soil instead of scaling its entire base.
        if (!emit(item.mesh, WorldInstance{item.x, item.y, item.z, item.scale, item.yaw, item.radius, item.scaleX,
                                           cropTag(item.cropPose)}))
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
            if (!e.reducedMotion && (e.kind == "growth" || e.kind == "multiply") && e.age >= 0 && e.age < 1.75f &&
                e.radius > 0 && e.age < e.duration) {
                if (count < 4) pulses[count++] = &e;
                else {
                    auto oldest = std::max_element(pulses, pulses+4, [](auto a, auto b){return a->age < b->age;});
                    if (e.age < (*oldest)->age) *oldest = &e;
                }
            }
    }
    bool active() const { return count != 0; }
    static bool isCrop(const std::string &mesh) { return mesh.rfind("crop:", 0) == 0; }
    bool affects(const std::string &mesh) const { return active() && isCrop(mesh); }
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

struct InstanceView {
    sun::V3 eye, forward;
    explicit InstanceView(const WorldScene &scene)
        : eye{scene.eyeNight[0], scene.eyeNight[1], scene.eyeNight[2]},
          forward{scene.viewForward[0], scene.viewForward[1], scene.viewForward[2]} {}
    template<class Row> bool visible(const Row &item) const {
        const sun::V3 d{item.x - eye.x, item.y - eye.y, item.z - eye.z};
        const float radius = std::max(.5f, item.radius);
        return dot(d, forward) >= -radius && dot(d, d) <= (225 + radius) * (225 + radius);
    }
    bool same(const InstanceView &v) const {
        return eye.x == v.eye.x && eye.y == v.eye.y && eye.z == v.eye.z &&
               forward.x == v.forward.x && forward.y == v.forward.y && forward.z == v.forward.z;
    }
};

// Both transient uploads and resident pages visit the same meshes in order.
// Report empty ranges as well, so a hidden mesh cannot retain its old draw.
// A camera cut never removes a caster from the light's view.
template <bool resident = false, class Groups, class Name, class Emit, class Range>
uint32_t visibleGroups(const WorldScene &scene, Groups &groups, const CropPulses &pulses,
                       Name meshName, Emit emit, Range range) {
    const InstanceView view(scene);
    uint32_t cursor = 0;
    for (size_t id = 0; id < groups.size(); ++id) {
        auto &rows = groups[id];
        const auto first = cursor;
        const bool crop = !rows.empty() && CropPulses::isCrop(meshName(id));
        for (size_t j = 0; j < rows.size(); ++j) {
            auto &row = rows[j];
            const bool contact = view.visible(row);
            // The resident meshlet selector reads the entire placement. The
            // contact sphere can leave the view before the last leaf does.
            if (!contact && !(resident && crop)) continue;
            const float tag = crop ? cropTag(cropKey(row.pad), pulses.tag(row.x, row.z)) : row.pad;
            if constexpr (resident) emit(row, tag, cursor, j, contact);
            else emit(row, tag, cursor, j);
            if (contact) ++cursor;
        }
        range(id, first, cursor - first);
    }
    return cursor;
}

// Visible identifiers refer to the unchanged, mesh-ordered placement.
// Camera changes can update these without publishing the transforms again.
struct VisiblePage {
    struct Range { uint32_t first, count; };
    std::vector<uint32_t> ids;
    std::vector<Range> ranges;
    bool changed = false;
    // A shorter identical prefix only changes the draw count.
    void record(uint32_t cursor, uint32_t index) {
        if (cursor == ids.size()) {
            ids.push_back(index);
            changed = true;
        } else if (ids[cursor] != index) {
            ids[cursor] = index;
            changed = true;
        }
    }
};

// A resident page uses its original placement buffer for contact shadows.
// Keep only culling bounds on fixed pages. Mutable pages already have the
// ordered camera selection. The solar selection never enters this list.
class ContactSelection {
    struct Bounds { float x, y, z, radius; };
    std::vector<Bounds> bounds;
    InstanceView last{WorldScene{}};
    bool valid = false;
  public:
    void fixed(const std::vector<WorldInstance> &rows) {
        valid = false;
        bounds.clear();
        bounds.reserve(rows.size());
        for (const auto &row : rows) bounds.push_back({row.x, row.y, row.z, row.radius});
    }
    void select(const InstanceView &view, VisiblePage &page) {
        page.changed = false;
        if (valid && view.same(last)) return;
        last = view;
        valid = true;
        uint32_t cursor = 0;
        for (uint32_t i = 0; i < bounds.size(); ++i)
            if (view.visible(bounds[i])) page.record(cursor++, i);
        page.ids.resize(cursor);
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
        for (size_t i = 0; i < slots_.size(); ++i) {
            const auto &a = slots_[i], &b = other.slots_[i];
            if (a.size() != b.size() || !std::equal(a.begin(), a.end(), b.begin(), [](const auto &x, const auto &y) {
                    return samePlacementRow(x, y) && cropKey(x.pad) == cropKey(y.pad);
                }))
                return false;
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
    // Only modified spans require a new upload. Contact IDs are independent
    // of the pulse state stored on the resident transforms.
    template <class Upload>
    bool select(const WorldScene &scene, const std::vector<std::string> &names,
                const CropPulses &pulses, VisiblePage &page, Upload upload) {
        if (names.size() != slots_.size() || count_ > UINT32_MAX) return false;
        page.ranges.resize(slots_.size());
        page.changed = false;
        uint32_t base = 0;
        size_t lo = SIZE_MAX, hi = 0;
        const auto cursor = visibleGroups<true>(scene, slots_, pulses,
            [&](size_t i) -> const std::string & { return names[i]; },
            [&](WorldInstance &row, float tag, uint32_t index, size_t j, bool contact) {
                if (contact) page.record(index, base + uint32_t(j));
                if (row.pad != tag) {
                    row.pad = tag;
                    lo = std::min(lo, j);
                    hi = j + 1;
                }
            },
            [&](size_t i, uint32_t first, uint32_t count) {
                auto &rows = slots_[i];
                if (hi) upload(base + lo, rows.data() + lo, hi - lo);
                page.ranges[i] = {first, count};
                base += uint32_t(rows.size());
                lo = SIZE_MAX;
                hi = 0;
            });
        // A shorter identical prefix needs only the new draw counts.
        page.ids.resize(cursor);
        return true;
    }
};
} // namespace wild::render
