#pragma once
#include "world-scene.h"
#include "cast-source.h"
#include "actor-catalog.h"
#include "world-prop-instances.h"
#include "guardian-vortex.h"
#include <algorithm>
#include <array>
#include <cstdint>
#include <cmath>
#include <cstring>

namespace wild::render {
// A brief spell takes priority over a restored raid, then workers. Keep
// publication order for requests of equal priority.
struct ActorRequest {
    int id = -1;
    size_t pending = 0;
    bool unavailable = false;
    bool consider(int candidate) {
        if (candidate < 0 || size_t(candidate) >= std::size(actors::actorNames)) return false;
        auto priority = [](int model) {
            return model == actors::guardianId ? 3 : actors::isAnimal(model) ? 2 : 1;
        };
        if (id >= 0 && priority(id) >= priority(candidate)) return false;
        id = candidate;
        return true;
    }
};

// A snapshot can have many copies of one model. Keep the first occurrence
// for stable streaming order and count all waiting actors for the loading UI.
// Portrait and flight share the guardian slot with the summoned actor.
class ActorDemand {
    std::array<size_t, std::size(actors::actorNames)> users_{};
    std::array<int, std::size(actors::actorNames)> order_{};
    size_t count_ = 0;
    unsigned warm_ = 0;

  public:
    static constexpr size_t capacity = std::size(actors::actorNames);
    static constexpr std::uint64_t graceMs = 15000;
    using RetryTimes = std::array<std::uint64_t, capacity>;

    bool add(int id) {
        if (id < 0 || size_t(id) >= capacity) return false;
        if (!users_[id]++) order_[count_++] = id;
        return true;
    }
    void anticipate(unsigned mask) { warm_ = mask; }
    bool speculative(int id) const {
        return actors::isAnimal(id) && !users_[id] && (warm_ & (1u << id));
    }
    bool wants(int id, bool guide) const {
        return id >= 0 && size_t(id) < capacity && (users_[id] || speculative(id) || (guide && id == actors::guardianId));
    }
    template<class Slots>
    ActorRequest request(const Slots &resident, bool guide, std::uint64_t now = 0,
                         const RetryTimes *retry = nullptr) const {
        ActorRequest result;
        auto visit = [&](int id, size_t count) {
            if (resident[id]) return;
            result.pending += count;
            if (retry && now < (*retry)[id]) result.unavailable = true;
            else result.consider(id);
        };
        for (size_t i = 0; i < count_; ++i) visit(order_[i], users_[order_[i]]);
        if (guide) visit(actors::guardianId, 1);
        // Never delay an on-screen actor or count a forecast in load progress.
        if (result.id < 0 && warm_)
            for (int id=0; id<int(capacity); ++id)
                if (speculative(id) && !resident[id] && (!retry || now >= (*retry)[id])) {
                    result.id = id;
                    break;
                }
        return result;
    }

    // Use real frame time even while paused. Refresh all requested models
    // before returning at most one retirement to the API resource owner.
    template<class Slots>
    int expired(Slots &resident, bool guide, std::uint64_t now) const {
        int result = -1;
        for (size_t i = 0; i < capacity; ++i) {
            const auto &slot = resident[i];
            if (!slot) continue;
            if (wants(int(i), guide)) slot->lastSeen = now;
            else if (result < 0 && now >= slot->lastSeen && now - slot->lastSeen >= graceMs)
                result = int(i);
        }
        return result;
    }
};

// Inputs are borrowed for one frame. A missing sun map projects outside the
// atlas while the sky is already drawable during progressive loading.
struct Environment {
    unsigned biome, seed;
    float low, span, night, elapsed;
    const float *bounds, *lamps, *sun;
};
inline void environment(WorldScene &s, const Environment &e, unsigned width, unsigned height) {
    s.eyeNight[3] = e.night;
    s.visual[0] = e.elapsed;
    s.visual[1] = float(e.biome);
    s.visual[2] = float(width);
    s.visual[3] = float(height);
    std::copy_n(e.bounds, 4, s.bounds);
    if (e.sun)
        std::copy_n(e.sun, 16, s.sunVP);
    else {
        std::fill_n(s.sunVP, 16, 0.f);
        s.sunVP[12] = 4.f;
        s.sunVP[15] = 1.f;
    }
    std::copy_n(e.lamps, 48, s.lamps);
    if (e.night > 0 && e.night < 1) {
        for (int i = 0; i < 48; i += 4) {
            float *lamp = s.lamps + i;
            const float threshold = .28f + .25f * std::sin(lamp[0]*.71f + lamp[2]*.43f);
            const float u = std::clamp((e.night-threshold)/.38f, 0.f, 1.f);
            lamp[3] *= u*u*(3-2*u);
        }
    }
    setWaterField(s, e.seed, e.low, e.span);
    setGroundFog(s, e.biome);
}

inline void footprints(WorldScene &s, const WorldInstance *disks, size_t count) {
    for (size_t i = 0; i < std::min<size_t>(count, 12); ++i) {
        const auto &a = disks[i];
        s.footprints[i][0] = a.x;
        s.footprints[i][1] = a.z;
        s.footprints[i][2] = a.radius;
        s.footprints[i][3] = a.radius < .6f ? 1.52f : a.radius * 1.8f;
    }
}

// Only indices are sorted. A camera change never moves palettes or rewrites
// cached material uniforms. Ties keep publication order without a scratch sort.
template<class Rows, class OnVisible>
void visibleActors(const WorldScene &scene, const Rows &actors, std::vector<size_t> &order, OnVisible visit) {
    order.clear();
    auto distance = [&](size_t i) {
        const auto &a = actors[i];
        const float x = a.x - scene.eyeNight[0], y = a.y - scene.eyeNight[1], z = a.z - scene.eyeNight[2];
        return x*x + y*y + z*z;
    };
    for (size_t i = 0; i < actors.size(); ++i) {
        const auto &a = actors[i];
        const float reach = std::max(3.f, 5 * a.scale);
        const float front = (a.x - scene.eyeNight[0]) * scene.viewForward[0] +
                            (a.y - scene.eyeNight[1]) * scene.viewForward[1] +
                            (a.z - scene.eyeNight[2]) * scene.viewForward[2];
        if (front < -reach || distance(i) > (225 + reach) * (225 + reach)) continue;
        order.push_back(i);
        visit(a);
    }
    std::sort(order.begin(), order.end(), [&](size_t a, size_t b) {
        const auto x = distance(a), y = distance(b);
        return x == y ? a < b : x > y;
    });
}

// Preserve publication order for ground contacts and footprint uniforms.
// The mesh order above is independently sorted for transparency. SDL appends
// to the prop stream. WebGPU can keep an unchanged prefix on the device.
template<class Rows, class Project>
bool actorContacts(WorldScene &scene, const Rows &actors, std::vector<size_t> &order,
                   std::vector<WorldInstance> &instances, size_t first, Project project) {
    size_t cursor = first;
    bool changed = false;
    visibleActors(scene, actors, order, [&](const auto &row) {
        WorldInstance disk;
        if (!project(row, disk)) return;
        if (cursor == instances.size()) {
            instances.push_back(disk);
            changed = true;
        } else if (std::memcmp(&instances[cursor], &disk, sizeof disk)) {
            instances[cursor] = disk;
            changed = true;
        }
        ++cursor;
    });
    instances.resize(cursor);
    if (cursor > first) footprints(scene, &instances[first], cursor - first);
    return changed;
}

// Readiness describes resources, never simulation state. A backend implements
// only commands. The ordering, visibility and lifetime of layers live here.
struct Layers {
    bool sky, terrain, props, water, effects;
    const WorldActor *portrait;
    float width, height, portraitWidth, portraitHeight;
};
template<class Commands>
bool compose(Commands &gpu, const Layers &layers, const float *vp) {
    if (!layers.sky) return true;
    if (!gpu.sky()) return false;
    if (!layers.terrain) return true;
    if (!gpu.terrain() || !gpu.contacts() || (layers.props && !gpu.props()) || !gpu.actors())
        return false;
    // The transparent shore must preserve submerged geometry.
    if (layers.water && !gpu.water()) return false;
    if (layers.effects && !gpu.effects()) return false;
    auto halo = [&](const WorldActor &actor, bool portrait) {
        if (actor.model != "guardian" || (actor.clip != "Tutorial_Idle" &&
            actor.time >= (actor.clip=="Spell_Awakening" ? guardian::ritualDuration : guardian::gestureDuration)))
            return true;
        const auto u = defense::guardianVortex(actor, vp, portrait,
            portrait ? layers.portraitWidth : layers.width, portrait ? layers.portraitHeight : layers.height);
        return gpu.vortex(u, portrait);
    };
    for (size_t i = 0; i < gpu.actorCount(); ++i)
        if (const auto *a = gpu.actor(i); a && !halo(*a, false)) return false;
    if (layers.portrait) {
        gpu.beginPortrait();
        const bool ok = gpu.portrait() && halo(*layers.portrait, true);
        gpu.endPortrait();
        return ok;
    }
    return true;
}
} // namespace wild::render
