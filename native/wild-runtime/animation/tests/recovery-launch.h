#pragma once
#include "../motion-asset.h"
#include "../../physics/fall.h"
#include "../../world-frame.h"
#include "../../motion/collider-pose.h"
#include "ragdoll-data.h"
#include "motion-file.h"
#include <algorithm>
#include <cmath>
#include <filesystem>
#include <stdexcept>
#include <vector>

namespace wild::animation {
struct RecoveryLaunch {
    physics::Links links;
    physics::BodyFrame frame;
    physics::FittedLaunch fitted;
    std::vector<motion::Transform> bones;
    motion::Transform root;
    motion::PoseView standing() const { return {root, {}, bones.data(), bones.size()}; }
};
inline RecoveryLaunch recoveryLaunch(const MotionAsset &asset, const std::filesystem::path &packs,
                                     const WorldFrame &worldFrame, float x, float z, float yaw) {
    if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(yaw) || asset.species.empty())
        throw std::runtime_error("Invalid recovery launch location");
    const double height = worldFrame.heightAt(x, z);
    if (!std::isfinite(height))
        throw std::runtime_error("Missing recovery launch terrain");
    const auto bytes =
        motion_file_detail::readBounded(packs / (asset.species + ".wgc1"), 72 + 32 + 4096 * 36);
    const auto colliders = physics::readColliders(bytes.data(), bytes.size());
    RecoveryLaunch result{};
    result.links = physics::bindLinks(asset, physics::ragdollSpecs);
    result.bones.resize(asset.rest.size());
    result.root.v[0] = x;
    result.root.v[1] = height + .1;
    result.root.v[2] = z;
    result.root.v[4] = std::sin(double(yaw) * .5);
    result.root.v[6] = std::cos(double(yaw) * .5);
    const auto it = std::find(asset.clipNames.begin(), asset.clipNames.end(), "Running");
    if (it == asset.clipNames.end())
        throw std::runtime_error("Missing Running clip");
    const auto index = static_cast<std::size_t>(it - asset.clipNames.begin());
    if (index >= asset.clips.size())
        throw std::runtime_error("Missing Running data");
    std::vector<motion::Matrix> matrices(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> palette(asset.rig.jointCount());
    const physics::Point origin{double(x), height + .1, double(z)};
    if (!asset.clips[index].sample(.23, asset.rest.data(), result.bones.data(), result.bones.size()) ||
        !asset.rig.evaluate(result.standing(), matrices.data(), matrices.size(), palette.data(),
                            palette.size()) ||
        !physics::captureFrame(result.links, matrices.data(), matrices.size(), origin, result.frame))
        throw std::runtime_error("Recovery running capture failed");
    motion::ColliderPose sampler(asset, colliders);
    physics::CollisionVolumes volumes{};
    if (!sampler.fit(matrices.data(), matrices.size(), origin, result.frame, volumes))
        throw std::runtime_error("Recovery collider fit failed");
    const physics::LaunchInput input{{std::cos(double(yaw)), .2, -std::sin(double(yaw))},
                                     {.25 * std::cos(double(yaw)), .1, -.25 * std::sin(double(yaw))},
                                     .45,
                                     2.25,
                                     1,
                                     double(yaw)};
    if (!physics::prepareFittedLaunch(result.frame, result.links, physics::ragdollSpecs, input, volumes,
                                      result.fitted))
        throw std::runtime_error("Recovery fitted launch failed");
    return result;
}
} // namespace wild::animation
