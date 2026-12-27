#pragma once
#include "guardian-emit.h"
#include "actor-catalog.h"

namespace wild::render {
struct ThreatMarker { float x, y, z; };

// Call only for a missing model. A resident animal missing its pose is
// handled by animation and must not acquire a loading marker.
inline void missingActor(std::vector<ThreatMarker> &markers, int model, const WorldActor &row) {
    if (actors::isAnimal(model)) markers.push_back({row.x, row.y, row.z});
}

// Markers cover missing resident animals. Beam emitters use the same pose and
// effects as the scene. The return value is the emitted beam vertex count.
template<class Terrain>
size_t worldEffects(const std::vector<WorldEffect> &effects, const Terrain &surface,
                    const std::vector<ThreatMarker> &threatMarkers, const WorldActor *guardian,
                    const ActorPackage *asset, const WorldCamera &camera, std::vector<DefenseVertex> &verts) {
    buildDefenseGeometry(effects, surface, verts);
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
    const auto before = verts.size();
    if (guardian && asset)
        appendGuardianBeams(verts, *guardian, *asset, effects, camera.distance);
    return verts.size() - before;
}
} // namespace wild::render
