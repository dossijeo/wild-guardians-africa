#pragma once
#include "world-geometry-plan.h"
#include "world-instances.h"
#include "world-camera.h"
#include "actor-detail.h"
namespace wild::render::visible_plan {
// Draw and cull against the same camera and physical render target. In
// particular SDL may rasterize above the logical display resolution.
struct Projection {
    sun::Matrix vp;
    geometry::View selection;
    void adapt(ActorProjection &actors, const WorldScene &scene, unsigned height) {
        actors.update(scene, height);
    }

    bool prepare(WorldScene &scene, const WorldCamera &cam, unsigned width, unsigned height,
                 const Environment &lighting) {
        if (!worldView(cam.x, cam.y, cam.z, cam.yaw, cam.pitch, cam.distance,
                       width, height, scene, vp.x)) return false;
        environment(scene, lighting, width, height);
        selection = selectionView(vp.x, scene.eyeNight[0], scene.eyeNight[1], scene.eyeNight[2], height);
        return true;
    }
};

// Four bands per horizontal axis, with unbounded outer bands. Each float
// contains two exact 12-bit masks. Intersection at the receiver preserves
// the original lamp order, even while individual lights fade at dusk.
inline void lightBands(WorldScene &scene) {
    unsigned masks[4]{};
    for (unsigned j = 0; j < 12; ++j) {
        const auto *lamp = scene.lamps + 4*j;
        if (!(lamp[3] > 0)) continue;
        for (unsigned axis : {0u, 2u}) {
            const float origin = scene.eyeNight[axis] + 16.f*scene.viewForward[axis];
            const float delta = lamp[axis] - origin;
            // Smooth falloff is zero at 8 m. Pad the bounds for roundoff.
            const float low = delta - 8.125f, high = delta + 8.125f;
            const auto bit = 1u << (j + (axis ? 12 : 0));
            if (low <= -12.f) masks[0] |= bit;
            if (low <= 0.f && high >= -12.f) masks[1] |= bit;
            if (low <= 12.f && high >= 0.f) masks[2] |= bit;
            if (high >= 12.f) masks[3] |= bit;
        }
    }
    scene.viewForward[3] = float(masks[0]);
    scene.viewRight[3] = float(masks[1]);
    scene.viewUp[3] = float(masks[2]);
    // Negative marks a prepared list. A default zero retains the full loop.
    scene.fog[3] = -1.f - float(masks[3]);
}

struct Boundaries {
    size_t contactStart;
    uint32_t contacts;
};
inline void gatherCover(const WorldScene &scene, const geometry::View &view, Meadow &meadow,
                        const std::vector<WorldItem> &items, float elapsed,
                        std::vector<WorldInstance> &visible, std::vector<InstanceBatch> &batches) {
    meadow.gather(visible, batches, items, {scene.eyeNight[0], scene.eyeNight[1], scene.eyeNight[2]},
                  {scene.viewForward[0], scene.viewForward[1], scene.viewForward[2]}, elapsed, view);
}
// The caller owns all scratch storage and is responsible for a valid world
// and view. This is the former SDL traversal, including its cull and order.
template <class Meshes, class Groups, class Items, class Actors, class Contact>
Boundaries prepare(WorldScene &scene, const geometry::View &view, const Meshes &meshes,
                   const Groups &groups, const Items &items, const Actors &actors, const CropPulses &pulses,
                   Meadow &meadow, float elapsed, size_t capacity, std::vector<WorldInstance> &visible,
                   std::vector<InstanceBatch> &batches, std::vector<size_t> &actorOrder, Contact contact) {
    visible.clear();
    visible.reserve(capacity);
    batches.clear();
    const auto contactStart = visibleGroups(scene, groups, pulses,
        [&](size_t id) -> const std::string & { return meshes[id].name; },
        [&](const WorldInstance &row, float tag, uint32_t, size_t) {
            visible.push_back(row);
            visible.back().pad = tag;
        },
        [&](size_t id, uint32_t first, uint32_t count) {
            if (count) batches.push_back({id, first, count});
        });
    actorContacts(scene, actors, actorOrder, visible, contactStart, contact);
    const auto contacts = uint32_t(visible.size());
    gatherCover(scene, view, meadow, items, elapsed, visible, batches);
    return {contactStart, contacts};
}
} // namespace wild::render::visible_plan
