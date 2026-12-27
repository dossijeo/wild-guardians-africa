#pragma once
#include "world-geometry-plan.h"
#include "world-instances.h"
namespace wild::render::visible_plan {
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
Boundaries prepare(const WorldScene &scene, const geometry::View &view, const Meshes &meshes,
                   const Groups &groups, const Items &items, const Actors &actors, const CropPulses &pulses,
                   Meadow &meadow, float elapsed, size_t capacity, std::vector<WorldInstance> &visible,
                   std::vector<InstanceBatch> &batches, std::vector<size_t> &actorOrder, Contact contact) {
    visible.clear();
    visible.reserve(capacity);
    batches.clear();
    for (size_t id = 0; id < groups.size(); ++id) {
        const uint32_t first = uint32_t(visible.size());
        const auto &rows = groups[id];
        visibleGroup(scene, meshes[id].name, rows, pulses, [&](size_t j, float tag) {
            visible.push_back(rows[j]);
            visible.back().pad = tag;
        });
        const uint32_t count = uint32_t(visible.size()) - first;
        if (count) batches.push_back({id, first, count});
    }
    const auto contactStart = visible.size();
    visibleActors(scene, actors, actorOrder, [&](const auto &actor) {
        WorldInstance disk;
        if (contact(actor, disk)) visible.push_back(disk);
    });
    const auto contacts = uint32_t(visible.size());
    gatherCover(scene, view, meadow, items, elapsed, visible, batches);
    return {contactStart, contacts};
}
} // namespace wild::render::visible_plan
