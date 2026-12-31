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
