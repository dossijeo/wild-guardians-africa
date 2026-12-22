#pragma once
#include "walk-data.h"
#include "../../motion/playback.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace wild::animation {
inline void checkWalk(const MotionAsset &asset, const nlohmann::json &samples) {
    if (asset.species != "lion" && asset.species != "warthog")
        return;
    const auto &rig = asset.rig;
    auto require = [](bool ok) {
        if (!ok)
            throw std::runtime_error("Walk correction mismatch");
    };
    auto near = [&](double x, double expected) {
        require(std::isfinite(x) && std::isfinite(expected) && std::abs(x - expected) < 2e-5);
    };
    const auto index = std::find(asset.clipNames.begin(), asset.clipNames.end(), "Walking");
    require(index != asset.clipNames.end() && samples.size() == 40);
    std::vector<Matrix> local(rig.nodeCount()), world(rig.nodeCount());
    std::vector<JointMatrix> output(rig.jointCount());
    motion::PoseArena arena(1, rig.boneCount());
    motion::PaletteBatch batch(1, rig.jointCount(), rig.nodeCount());
    const WalkCorrection correction{local.data(), local.size(), lionSpine,
                                    asset.species == "warthog" ? &warthogFeet : nullptr};
    motion::Playback actor{1, &asset, std::size_t(index - asset.clipNames.begin()), 0, {}, {}, &correction};
    for (const auto &sample : samples) {
        const double half = sample.at("yaw").get<double>() / 2;
        actor.time = sample.at("time").get<double>();
        actor.root.v[4] = std::sin(half);
        actor.root.v[6] = std::cos(half);
        require(samplePlayback(&actor, 1, arena, batch));
        require(rig.evaluate(arena.view(1), world.data(), world.size(), output.data(), output.size(),
                             &correction));
        const auto &expected = sample.at("world");
        require(world.size() == expected.size());
        for (std::size_t i = 0; i < world.size(); ++i)
            for (std::size_t k = 0; k < 16; ++k)
                near(world[i].v[k], expected.at(i).at(k).get<double>());
        const auto &palette = sample.at("palette");
        require(batch.used() * 16 == palette.size());
        for (std::size_t k = 0; k < palette.size(); ++k)
            near(batch.data()[k / 16].v[k % 16], palette.at(k).get<double>());
    }
}
} // namespace wild::animation
