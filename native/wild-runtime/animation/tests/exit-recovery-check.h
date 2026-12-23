#pragma once
#include "../../motion/exit-blend.h"
#include "../../motion/impact-sequence.h"
#include "../../motion/animal-sampler.h"
#include "../../motion/local-rotation.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace wild::animation {
inline void checkExitRecovery(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                              const RecoveryClip &recovery, const SupportAsset &samples,
                              const SupportAsset &support, const motion::PoseView &pose,
                              const physics::Hit &hit, physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto sequence = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, samples);
    motion::AnimalSampler sampler(asset, support);
    motion::ExitBlend exit(asset);
    std::vector<motion::Matrix> world(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> palette(asset.rig.jointCount()), sourcePalette(asset.rig.jointCount());
    std::size_t hipBone = asset.boneNames.size(), hipNode = asset.rig.nodeCount(), bone = 0;
    for (std::size_t i = 0; i < asset.boneNames.size(); ++i) {
        std::string_view n = asset.boneNames[i];
        if (n.rfind("mixamorig", 0) == 0) {
            n.remove_prefix(9);
            if (!n.empty() && (n[0] == ':' || n[0] == '_'))
                n.remove_prefix(1);
        }
        if (n == "Hips") {
            require(hipBone == asset.boneNames.size(), "Duplicate hip");
            hipBone = i;
        }
    }
    for (std::size_t n = 0; n < asset.rig.nodes().size(); ++n)
        if (asset.rig.nodes()[n].bone) {
            if (bone == hipBone)
                hipNode = n;
            ++bone;
        }
    require(hipNode < asset.rig.nodeCount(), "Missing hip");
    const auto allocations = allocation_test::calls;
    constexpr std::uint64_t id = 71;
    require(sequence->start(id, pose, hit, 0.), "Exit sequence start failed");
    unsigned guard = 0;
    while (!sequence->complete() && guard++ < 2200)
        require(sequence->advance(std::chrono::nanoseconds(16666667), 1, terrain, flat, nullptr),
                "Exit sequence tick failed");
    require(sequence->complete(), "Exit sequence did not complete");
    const auto source = sequence->completedPose();
    require(source.bones &&
                asset.rig.evaluate(source, world.data(), world.size(), palette.data(), palette.size()),
            "Completed pose invalid");
    sourcePalette = palette;
    const auto sourceOrigin = std::array<double, 3>{source.root.v[0], source.root.v[1], source.root.v[2]};
    const auto sourceWorld = world[hipNode];
    physics::Quaternion q0{};
    require(motion::localRotation(sourceWorld, q0), "Invalid source hip rotation");
    const double since = 100.;
    require(exit.start(id, source, since), "Exit start failed");
    sequence->reset(); // Prove the source TRS was copied.
    const auto duration = actionDuration(asset.species, "Walking");
    require(sampler.sampleAction(id, "Walking", duration * .37, sourceOrigin[0] + 1.25, sourceOrigin[2] - .75,
                                 1.1, flat, nullptr),
            "Exit target sample failed");
    const auto target = sampler.launchPose();
    require(target.bones &&
                asset.rig.evaluate(target, world.data(), world.size(), palette.data(), palette.size()),
            "Target pose invalid");
    const auto targetWorld = world[hipNode];
    physics::Quaternion q1{};
    require(motion::localRotation(targetWorld, q1), "Invalid target hip rotation");
    auto comparePalette = [&](const motion::ActorPalette &actual,
                              const std::vector<motion::JointMatrix> &expected,
                              const std::array<double, 3> &origin) {
        require(actual.id == id && actual.data && actual.count == expected.size(), "Exit palette missing");
        for (std::size_t j = 0; j < actual.count; ++j)
            for (int k = 0; k < 16; ++k) {
                const bool position = k >= 12 && k <= 14;
                const double a = actual.data[j].v[k] + (position ? actual.origin[k - 12] : 0.);
                const double b = expected[j].v[k] + (position ? origin[k - 12] : 0.);
                require(std::isfinite(a) && std::isfinite(b) && std::abs(a - b) <= 2e-5,
                        "Exit endpoint differs");
            }
    };
    require(exit.sample(id, target, since), "Exit zero sample failed");
    comparePalette(exit.actorPalette(), sourcePalette, sourceOrigin);
    require(exit.sample(id, target, since + .15), "Exit midpoint failed");
    auto mid = exit.view();
    require(mid.bones && asset.rig.evaluate(mid, world.data(), world.size(), palette.data(), palette.size()),
            "Exit midpoint rig");
    for (int k = 0; k < 3; ++k) {
        const double a = sourceWorld.v[12 + k] + sourceOrigin[k],
                     b = targetWorld.v[12 + k] + target.root.v[k];
        const double current = world[hipNode].v[12 + k] + mid.root.v[k];
        require(std::isfinite(current) && std::abs(current - (a + b) * .5) <= 2e-5,
                "Hip midpoint position differs");
    }
    physics::Quaternion expected{}, actual{};
    require(physics::impact_rotation_detail::slerp(q0, q1, .5, expected) &&
                motion::localRotation(world[hipNode], actual),
            "Hip midpoint rotation invalid");
    double dot = 0;
    for (int k = 0; k < 4; ++k)
        dot += expected[k] * actual[k];
    require(std::abs(std::abs(dot) - 1) < 2e-5, "Hip midpoint rotation differs");
    require(exit.sample(id, target, since + .3) && exit.complete(), "Exit completion failed");
    require(asset.rig.evaluate(target, world.data(), world.size(), palette.data(), palette.size()),
            "Target endpoint rig");
    comparePalette(exit.actorPalette(), palette, {target.root.v[0], target.root.v[1], target.root.v[2]});
    require(!exit.sample(id, target, since + .31), "Completed exit accepted new sample");
    exit.reset();
    require(!exit.actorPalette().data && !exit.view().bones && !exit.complete(), "Exit reset retained pose");
    require(allocation_test::calls == allocations, "Exit recovery allocated");
    std::cout << "EXIT_RECOVERY " << asset.species << " endpoints=ok midpoint=ok\n";
}
} // namespace wild::animation
