#pragma once
#include "../motion-asset.h"
#include "../../world-frame.h"
#include <array>
#include <cmath>
#include <stdexcept>

namespace wild::animation {
inline void checkRecoveryContinuity(const std::array<WorldActor, 6> &poses, const MotionAsset &asset) {
    auto require = [](bool ok, const char *message) {
        if (!ok)
            throw std::runtime_error(message);
    };
    const auto joints = asset.rig.jointCount();
    require(joints > 0 && !poses[0].id.empty(), "missing recovery identity or joints");
    for (const auto &actor : poses) {
        require(actor.id == poses[0].id && actor.model == poses[0].model && actor.model == asset.species,
                "recovery actor identity changed");
        require(actor.bones.size() == joints * 16, "recovery palette size");
        require(std::isfinite(actor.x) && std::isfinite(actor.y) && std::isfinite(actor.z) &&
                    std::isfinite(actor.yaw) && std::isfinite(actor.scale) && actor.scale > 0,
                "invalid recovery placement");
        for (float value : actor.bones)
            require(std::isfinite(value), "nonfinite recovery palette");
    }
    constexpr double eps = 2e-5;
    auto withinTolerance = [](double a, double b) { return std::abs(a - b) <= eps; };
    const auto &fall = poses[1];
    const auto &entry = poses[2];
    require(withinTolerance(fall.x, entry.x) && withinTolerance(fall.y, entry.y) &&
                withinTolerance(fall.z, entry.z) && withinTolerance(fall.yaw, entry.yaw) &&
                withinTolerance(fall.scale, entry.scale),
            "recovery entry placement discontinuity");
    for (std::size_t k = 0; k < fall.bones.size(); ++k)
        require(withinTolerance(fall.bones[k], entry.bones[k]), "recovery entry palette discontinuity");
    // Height/hip translation may differ after terrain correction. Compare only
    // rotation and scale of each joint to the initial Running pose.
    const auto &initial = poses[0];
    const auto &final = poses[5];
    for (std::size_t j = 0; j < joints; ++j)
        for (std::size_t c = 0; c < 3; ++c)
            for (std::size_t r = 0; r < 3; ++r) {
                const auto i = j * 16 + c * 4 + r;
                require(withinTolerance(initial.bones[i], final.bones[i]),
                        "final Running rotation discontinuity");
            }
}
} // namespace wild::animation
