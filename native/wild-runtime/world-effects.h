#pragma once
#include "guardian-emit.h"
#include "actor-catalog.h"
#include "awakening-roots.h"
#include <algorithm>
#include <array>
#include <tuple>

namespace wild::render {
struct ThreatMarker { float x, y, z; };

// Call only for a missing model. A resident animal missing its pose is
// handled by animation and must not acquire a loading marker.
inline void missingActor(std::vector<ThreatMarker> &markers, int model, const WorldActor &row) {
    if (actors::isAnimal(model)) markers.push_back({row.x, row.y, row.z});
}

inline void appendThreatMarkers(const std::vector<ThreatMarker> &threatMarkers, std::vector<DefenseVertex> &verts) {
    // A small amber chevron stays at the confirmed threat until its mesh is
    // visible. It has no collision, extra hit area or effect on the simulation.
    for (const auto &p : threatMarkers) {
        for (float side : {-1.f, 1.f}) {
            DefenseVertex tip{p.x, p.y + .68f, p.z, 1.f, .58f, .12f, .94f};
            DefenseVertex l{p.x + .28f * side, p.y + 1.24f, p.z, 1.f, .78f, .32f, .95f};
            for (float z : {-1.f, 1.f}) {
                DefenseVertex edge{p.x, l.y, p.z + .28f * z, 1.f, .74f, .28f, .95f};
                verts.insert(verts.end(), {tip, l, edge});
            }
        }
    }
}

// One mesh per terrain. The ground layer can outlive a publication, a
// camera move or a model upload. Append markers and beams in draw order.
// Keep values only: never borrow an actor or a model across frames.
class EffectMesh {
    roots::Ground roots_;
    std::vector<WorldEffect> items_;
    std::vector<ThreatMarker> markers_;
    std::vector<DefenseVertex> vertices_;
    size_t ground_ = 0, beams_ = 0;
    unsigned width_ = 0, height_ = 0;
    bool groundDirty_ = false, caster_ = false;
    std::string clip_;
    std::array<float, 7> pose_{};

    static auto fields(const WorldEffect &e) {
        return std::tie(e.kind, e.x, e.y, e.z, e.radius, e.age, e.duration, e.toX, e.toY, e.toZ,
                        e.reducedMotion, e.strikeYaw, e.blocked, e.chargeLength,
                        e.blessingSeed,e.blessingHeight,e.blessingWeight);
    }
  public:
    const auto &effects() const { return items_; }
    const auto &vertices() const { return vertices_; }
    size_t beamCount() const { return beams_; }
    void invalidate() { groundDirty_ = true; roots_.invalidate(); }

    void publish(const std::vector<WorldEffect> &items) {
        const auto end = items.begin() + WorldEffect::fitting(items.size());
        if (std::equal(items.begin(), end, items_.begin(), items_.end(),
                       [](const auto &a, const auto &b) {
                           return fields(a) == fields(b) && roots::same(a.roots,b.roots);
                       })) return;
        items_.assign(items.begin(), end);
        groundDirty_ = true;
    }

    // True also when the last visible layer disappears. The adapter must
    // then clear its draw count, even if there is nothing to upload.
    template<class Terrain>
    bool prepare(const Terrain &surface, const std::vector<ThreatMarker> &markers,
                 const WorldActor *guardian, const ActorPackage *asset, const WorldCamera &camera,
                 unsigned width=1280, unsigned height=720) {
        if (width_!=width || height_!=height || roots_.moved(camera)) {
            width_=width;
            height_=height;
            groundDirty_=true;
        }
        const bool casting = guardian && asset && !items_.empty() &&
                             CastSource::eligible(*guardian);
        std::array<float, 7> pose{};
        if (casting) pose = {guardian->x, guardian->y, guardian->z, guardian->yaw,
                             guardian->scale, guardian->time, camera.distance};
        const bool markersChanged = !std::equal(markers.begin(), markers.end(), markers_.begin(), markers_.end(),
            [](const auto &a, const auto &b) { return a.x == b.x && a.y == b.y && a.z == b.z; });
        if (!groundDirty_ && !markersChanged && caster_ == casting &&
            (!casting || (pose == pose_ && guardian->clip == clip_))) return false;

        const bool hadVertices = !vertices_.empty();
        if (groundDirty_) {
            buildDefenseGeometry(items_, surface, vertices_,width,height);
            roots_.append(vertices_,items_,surface,camera);
            ground_ = vertices_.size();
            groundDirty_ = false;
        }
        if (markersChanged) markers_ = markers;
        vertices_.resize(ground_);
        appendThreatMarkers(markers_, vertices_);
        const auto before = vertices_.size();
        caster_ = casting;
        if (casting) {
            pose_ = pose;
            clip_ = guardian->clip;
            appendGuardianBeams(vertices_, *guardian, *asset, items_, camera.distance);
        }
        beams_ = vertices_.size() - before;
        return hadVertices || !vertices_.empty();
    }
};
} // namespace wild::render
