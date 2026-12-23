#pragma once
#include "recovery-launch.h"
#include <cstring>
#include "../../motion/recovery-instance.h"
#include <array>
#include <stdexcept>
#include <vector>

namespace wild::animation {
using RecoveryActors = std::array<WorldActor, 6>;
inline RecoveryActors makeRecoveryActors(const MotionAsset &asset, const RecoveryLaunch &launch,
                                         const RecoveryClip &clip, const SupportAsset &recovery,
                                         const WorldFrame &frame) {
    std::vector<physics::TerrainTile> tiles;
    tiles.reserve(frame.chunks.size());
    for (const auto &chunk : frame.chunks)
        tiles.push_back({chunk.cx, chunk.cz, chunk.heights.data(), chunk.heights.size()});
    const physics::TerrainView terrain{tiles.data(), tiles.size()};
    motion::RecoveryInstance instance(asset, launch.links, clip, recovery);
    RecoveryActors actors;
    auto record = [&](std::size_t index, const char *label) {
        const auto *palette = instance.palette();
        if (!palette)
            throw std::runtime_error("Missing native recovery palette");
        const auto &root = instance.view().root.v;
        auto &actor = actors[index];
        actor.id = actor.model = asset.species;
        actor.clip = label;
        actor.x = float(root[0]);
        actor.y = float(root[1]);
        actor.z = float(root[2]);
        actor.bones.resize(asset.rig.jointCount() * 16);
        std::memcpy(actor.bones.data(), palette, actor.bones.size() * sizeof(float));
    };
    if (!instance.start(launch.standing(), launch.frame, launch.fitted))
        throw std::runtime_error("Cannot start recovery");
    record(0, "Running");
    for (int i = 0; i < 150; ++i)
        if (!instance.fallStep(terrain))
            throw std::runtime_error("Recovery fall terrain step failed");
    record(1, "Fall");
    const auto *context = &frame;
    auto surface = [](void *context, double x, double z) -> double {
        return (*static_cast<const WorldFrame **>(context))
            ->heightAt(static_cast<float>(x), static_cast<float>(z));
    };
    if (!instance.beginRise(surface, &context))
        throw std::runtime_error("Cannot begin recovery");
    record(2, "GetUp");
    for (int step = 1; step <= 243; ++step) {
        if (!instance.riseStep(surface, &context))
            throw std::runtime_error("Cannot ground recovery pose");
        if (step == 39)
            record(3, "GetUp");
        else if (step == 132)
            record(4, "GetUp");
        else if (step == 243)
            record(5, "GetUp");
    }
    return actors;
}
} // namespace wild::animation
