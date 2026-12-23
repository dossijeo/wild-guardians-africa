#pragma once
#include "../motion-asset.h"
#include "../support.h"
#include "../../motion/animal-sampler.h"
#include "count-new.h"
#include <cmath>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline void checkOrdinaryPose(const MotionAsset &asset, const SupportAsset &support) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    motion::AnimalSampler sampler(asset, support);
    std::vector<motion::Matrix> world(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> palette(asset.rig.jointCount());
    auto surface = [](void *, double x, double z) -> double { return .07 * x - .04 * z; };
    motion::AnimalState animal{};
    animal.id = 71;
    animal.status = "walking";
    animal.x = 2;
    animal.z = 3;
    animal.heading = .4;
    animal.motionPhase = .23;
    const auto mark = allocation_test::calls;
    auto checkPose = [&](double elapsed) {
        require(sampler.sample(animal, elapsed, surface, nullptr), "Ordinary sample failed");
        const auto pose = sampler.launchPose();
        const auto actual = sampler.actorPalette();
        require(pose.bones && pose.count == asset.rig.boneCount() && actual.id == animal.id && actual.data &&
                    actual.count == palette.size(),
                "Ordinary launch pose missing");
        require(asset.rig.evaluate(pose, world.data(), world.size(), palette.data(), palette.size()),
                "Ordinary pose evaluation failed");
        for (int k = 0; k < 3; ++k)
            require(std::abs(pose.root.v[k] - actual.origin[k]) < 1e-8, "Ordinary origin mismatch");
        for (std::size_t j = 0; j < palette.size(); ++j)
            for (int k = 0; k < 16; ++k)
                require(std::isfinite(palette[j].v[k]) && std::isfinite(actual.data[j].v[k]) &&
                            std::abs(palette[j].v[k] - actual.data[j].v[k]) <= 2e-5,
                        "Ordinary palette mismatch");
        require(allocation_test::calls == mark, "Ordinary sampling allocated");
    };
    checkPose(1.0);
    animal.heading = 1.2;
    animal.hasPath = true;
    animal.hasWaypoint = true;
    animal.nextX = 3;
    animal.nextZ = 4;
    checkPose(1.1);
    animal.down = true;
    require(!sampler.sample(animal, 1.2, surface, nullptr) && !sampler.launchPose().bones &&
                !sampler.actorPalette().data,
            "Failed ordinary sample retained pose");
    require(allocation_test::calls == mark, "Ordinary invalid sample allocated");
}
} // namespace wild::animation
