#pragma once
#include "../motion-asset.h"
#include "../../motion/limb-ik.h"
#include "../../motion/local-rotation.h"
#include "count-new.h"
#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::animation {
inline void checkLimbIK(const MotionAsset &asset, const motion::PoseView &standing) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    require(standing.bones && standing.count == asset.rig.boneCount() &&
                standing.count == asset.boneNames.size(),
            "Invalid IK standing pose");
    motion::LimbIK solver(asset);
    std::vector<motion::Transform> bones(standing.bones, standing.bones + standing.count), original = bones;
    std::vector<motion::Matrix> world(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> palette(asset.rig.jointCount());
    auto evaluate = [&] {
        motion::PoseView pose{standing.root, standing.model, bones.data(), bones.size()};
        require(asset.rig.evaluate(pose, world.data(), world.size(), palette.data(), palette.size()),
                "IK evaluate failed");
    };
    auto findBone = [&](const std::string &name) {
        auto it = std::find(asset.boneNames.begin(), asset.boneNames.end(), name);
        require(it != asset.boneNames.end(), "Missing IK bone");
        return static_cast<std::size_t>(it - asset.boneNames.begin());
    };
    auto nodeFor = [&](std::size_t bone) {
        std::size_t ordinal = 0;
        for (std::size_t i = 0; i < asset.rig.nodes().size(); ++i)
            if (asset.rig.nodes()[i].bone && ordinal++ == bone)
                return i;
        throw std::runtime_error("Missing IK node");
    };
    auto point = [&](std::size_t node) -> physics::Point {
        return {world[node].v[12] + standing.root.v[0], world[node].v[13] + standing.root.v[1],
                world[node].v[14] + standing.root.v[2]};
    };
    auto distance = [](const physics::Point &a, const physics::Point &b) {
        return std::hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    };
    for (bool arm : {false, true})
        for (const char *side : {"Left", "Right"}) {
            bones = original;
            const auto upper = findBone(std::string(side) + (arm ? "Arm" : "UpLeg")),
                       knee = findBone(std::string(side) + (arm ? "ForeArm" : "Leg")),
                       foot = findBone(std::string(side) + (arm ? "Hand" : "Foot"));
            const auto un = nodeFor(upper), kn = nodeFor(knee), fn = nodeFor(foot);
            evaluate();
            const auto a = point(un), b = point(kn), c = point(fn);
            const double l1 = distance(a, b), l2 = distance(b, c), d = distance(a, c);
            require(std::isfinite(l1) && std::isfinite(l2) && l1 > 1e-5 && l2 > 1e-5 && d > 1e-5,
                    "Degenerate IK limb");
            physics::Quaternion q{};
            require(motion::localRotation(world[fn], q), "Invalid IK foot orientation");
            const double wanted = std::max(std::abs(l1 - l2) + .002, std::min(l1 + l2 - .002, d * .9));
            require(wanted > 0 && wanted < l1 + l2, "IK target unavailable");
            physics::Point target{}, pole{};
            for (int k = 0; k < 3; ++k) {
                target[k] = a[k] + (c[k] - a[k]) * wanted / d;
                pole[k] = b[k] - a[k];
            }
            motion::LimbGoal goal{upper, knee, foot, target, pole, q, l1, l2, 0};
            std::vector<motion::Transform> unchanged(bones.size());
            const auto mark = allocation_test::calls;
            require(solver.solve(standing.root, standing.model, bones.data(), bones.size(), goal),
                    "IK zero weight failed");
            require(allocation_test::calls == mark, "IK allocated");
            for (std::size_t i = 0; i < bones.size(); ++i)
                require(bones[i].v == original[i].v, "IK zero changed pose");
            goal.weight = 1;
            require(solver.solve(standing.root, standing.model, bones.data(), bones.size(), goal),
                    "IK solve failed");
            require(allocation_test::calls == mark, "IK allocated");
            for (std::size_t i = 0; i < bones.size(); ++i) {
                for (double v : bones[i].v)
                    require(std::isfinite(v), "Nonfinite IK pose");
                if (i != upper && i != knee && i != foot)
                    require(bones[i].v == original[i].v, "IK changed another bone");
            }
            evaluate();
            require(distance(point(fn), target) < .02, "IK target error");
            physics::Quaternion actual{};
            require(motion::localRotation(world[fn], actual), "Invalid solved foot orientation");
            double dot = 0;
            for (int k = 0; k < 4; ++k)
                dot += actual[k] * q[k];
            require(std::abs(dot) > .999, "IK foot orientation changed");
            std::copy(bones.begin(), bones.end(), unchanged.begin());
            std::swap(goal.knee, goal.upper);
            require(!solver.solve(standing.root, standing.model, bones.data(), bones.size(), goal),
                    "Reversed IK chain accepted");
            std::swap(goal.knee, goal.upper);
            goal.knee = bones.size();
            require(!solver.solve(standing.root, standing.model, bones.data(), bones.size(), goal),
                    "Invalid IK accepted");
            for (std::size_t i = 0; i < bones.size(); ++i)
                require(bones[i].v == unchanged[i].v, "Failed IK changed pose");
            require(allocation_test::calls == mark, "IK allocated on failure");
        }
}
} // namespace wild::animation
