#pragma once
#include "recovery-launch.h"
#include "motion-actor.h"
#include "../recovery.h"
#include "../../motion/fall-recovery.h"
#include "../../motion/rise-grounding.h"
#include <array>
#include <memory>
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
    auto bodies = std::make_unique<physics::Bodies>();
    if (!physics::startFall(launch.fitted, *bodies))
        throw std::runtime_error("Cannot start recovery fall");
    motion::FallRecovery player(asset, launch.links, clip);
    if (!player.bind(launch.standing(), launch.frame))
        throw std::runtime_error("Cannot bind recovery");
    motion::RiseGrounding grounding(asset, clip, recovery);
    motion::PaletteBatch batch(1, asset.rig.jointCount(), asset.rig.nodeCount());
    RecoveryActors actors;
    auto record = [&](std::size_t index, const motion::PoseView &pose, const char *label) {
        batch.reset();
        if (!batch.append(1, asset.rig, pose))
            throw std::runtime_error("Cannot evaluate recovery palette");
        actors[index] = fromMotionBatch(batch, asset.species, label);
    };
    record(0, launch.standing(), "Running");
    for (int i = 0; i < 150; i++)
        if (!physics::terrainStep(*bodies, launch.fitted, terrain, {0, -9.81, 0}))
            throw std::runtime_error("Recovery fall terrain step failed");
    if (!player.follow(*bodies))
        throw std::runtime_error("Cannot sample fallen pose");
    record(1, player.view(), "Fall");
    if (!player.beginRise(*bodies))
        throw std::runtime_error("Cannot begin recovery");
    const auto *context = &frame;
    auto surface = [](void *context, double x, double z) -> double {
        return (*static_cast<const WorldFrame **>(context))
            ->heightAt(static_cast<float>(x), static_cast<float>(z));
    };
    auto sample = [&](int step, std::size_t index, bool save) {
        const double age = step / 60.0;
        if (!player.sampleRise(age) || !grounding.sample(player.view(), age, surface, &context))
            throw std::runtime_error("Cannot ground recovery pose");
        if (save)
            record(index, grounding.view(), "GetUp");
    };
    sample(0, 2, true);
    for (int step = 1; step <= 243; step++) {
        const bool save = step == 39 || step == 132 || step == 243;
        const std::size_t index = step == 39 ? 3 : step == 132 ? 4 : 5;
        sample(step, index, save);
    }
    return actors;
}
} // namespace wild::animation
