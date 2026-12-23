#pragma once
#include "../animation/motion-asset.h"
#include "../physics/ragdoll.h"
#include "local-rotation.h"
#include "matrix.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <vector>

namespace wild::motion {
struct LimbGoal {
    std::size_t upper, knee, foot;
    physics::Point target, pole;
    physics::Quaternion orientation;
    double length1, length2, weight;
};
class LimbIK {
    const animation::Rig &rig_;
    std::vector<std::size_t> nodes_;
    std::vector<Transform> scratch_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> palette_;
    static double length(const physics::Point &p) noexcept { return std::hypot(p[0], p[1], p[2]); }
    static void normalize(physics::Point &p) noexcept {
        const double n = length(p);
        if (n > 0)
            for (auto &x : p)
                x /= n;
    }
    static physics::Point sub(const physics::Point &a, const physics::Point &b) noexcept {
        return {a[0] - b[0], a[1] - b[1], a[2] - b[2]};
    }
    static physics::Quaternion inverse(physics::Quaternion q) noexcept {
        q[0] = -q[0];
        q[1] = -q[1];
        q[2] = -q[2];
        return q;
    }

  public:
    explicit LimbIK(const animation::MotionAsset &asset)
        : rig_(asset.rig), scratch_(rig_.boneCount()), world_(rig_.nodeCount()), palette_(rig_.jointCount()) {
        nodes_.reserve(rig_.boneCount());
        for (std::size_t i = 0; i < rig_.nodes().size(); i++)
            if (rig_.nodes()[i].bone)
                nodes_.push_back(i);
        if (nodes_.size() != rig_.boneCount())
            throw std::invalid_argument("Invalid limb rig");
    }
    bool solve(Transform root, Transform model, Transform *bones, std::size_t count,
               const LimbGoal &goal) noexcept {
        if (!bones || count != scratch_.size() || goal.upper >= count || goal.knee >= count ||
            goal.foot >= count || goal.upper == goal.knee || goal.upper == goal.foot ||
            goal.knee == goal.foot || !std::isfinite(goal.weight) || goal.weight < 0 || goal.weight > 1 ||
            !std::isfinite(goal.length1) || !std::isfinite(goal.length2) || goal.length1 <= 0 ||
            goal.length2 <= 0)
            return false;
        const auto ancestor = [&](std::size_t parent, std::size_t child) {
            for (auto p = rig_.nodes()[nodes_[child]].parent; p >= 0; p = rig_.nodes()[p].parent)
                if (static_cast<std::size_t>(p) == nodes_[parent])
                    return true;
            return false;
        };
        if (!ancestor(goal.upper, goal.knee) || !ancestor(goal.knee, goal.foot))
            return false;
        for (double v : goal.target)
            if (!std::isfinite(v))
                return false;
        for (double v : goal.pole)
            if (!std::isfinite(v))
                return false;
        auto orientation = goal.orientation;
        if (!physics::impact_rotation_detail::normalize(orientation))
            return false;
        for (double v : root.v)
            if (!std::isfinite(v))
                return false;
        for (double v : model.v)
            if (!std::isfinite(v))
                return false;
        for (std::size_t i = 0; i < count; i++)
            for (double v : bones[i].v)
                if (!std::isfinite(v))
                    return false;
        if (goal.weight == 0)
            return true;
        std::copy_n(bones, count, scratch_.data());
        const PoseView pose{root, model, scratch_.data(), count};
        auto evaluate = [&]() noexcept {
            return rig_.evaluate(pose, world_.data(), world_.size(), palette_.data(), palette_.size());
        };
        auto point = [&](std::size_t bone) noexcept -> physics::Point {
            const auto &m = world_[nodes_[bone]].v;
            return {m[12] + root.v[0], m[13] + root.v[1], m[14] + root.v[2]};
        };
        auto parentRotation = [&](std::size_t bone, physics::Quaternion &q) noexcept {
            const int parent = rig_.nodes()[nodes_[bone]].parent;
            const auto matrix =
                parent < 0 ? multiply(compose(root, true), compose(model)) : world_[std::size_t(parent)];
            return localRotation(matrix, q);
        };
        auto aim = [&](std::size_t bone, const physics::Point &endpoint,
                       const physics::Point &target) noexcept {
            auto current = sub(endpoint, point(bone)), desired = sub(target, point(bone));
            normalize(current);
            normalize(desired);
            double dot = current[0] * desired[0] + current[1] * desired[1] + current[2] * desired[2];
            physics::Quaternion q{current[1] * desired[2] - current[2] * desired[1],
                                  current[2] * desired[0] - current[0] * desired[2],
                                  current[0] * desired[1] - current[1] * desired[0], 1 + dot};
            if (q[3] < 1e-8) {
                if (std::abs(current[0]) > std::abs(current[2]))
                    q = {-current[1], current[0], 0, 0};
                else
                    q = {0, -current[2], current[1], 0};
            }
            if (!physics::impact_rotation_detail::normalize(q))
                return false;
            physics::Quaternion boneWorld{}, parent{};
            if (!localRotation(world_[nodes_[bone]], boneWorld) || !parentRotation(bone, parent))
                return false;
            auto local = physics::impact_rotation_detail::product(
                inverse(parent), physics::impact_rotation_detail::product(q, boneWorld));
            if (!physics::impact_rotation_detail::normalize(local))
                return false;
            physics::impact_rotation_detail::write(scratch_[bone], local);
            return evaluate();
        };
        if (!evaluate())
            return false;
        const auto initialUpper = physics::impact_rotation_detail::rotation(scratch_[goal.upper]);
        const auto initialKnee = physics::impact_rotation_detail::rotation(scratch_[goal.knee]);
        const auto p = point(goal.upper);
        auto direction = sub(goal.target, p);
        const double distance = std::max(std::abs(goal.length1 - goal.length2) + .001,
                                         std::min(goal.length1 + goal.length2 - .001, length(direction)));
        if (!(distance > 0) || !std::isfinite(distance))
            return false;
        normalize(direction);
        auto pole = goal.pole;
        const double dp = pole[0] * direction[0] + pole[1] * direction[1] + pole[2] * direction[2];
        for (int i = 0; i < 3; i++)
            pole[i] -= dp * direction[i];
        normalize(pole);
        const double along =
            (goal.length1 * goal.length1 + distance * distance - goal.length2 * goal.length2) /
            (2 * distance);
        const double height = std::sqrt(std::max(0.0, goal.length1 * goal.length1 - along * along));
        physics::Point desired{};
        for (int i = 0; i < 3; i++)
            desired[i] = p[i] + direction[i] * along + pole[i] * height;
        if (!aim(goal.upper, point(goal.knee), desired) || !aim(goal.knee, point(goal.foot), goal.target))
            return false;
        physics::Quaternion mixed{};
        if (!physics::impact_rotation_detail::slerp(
                initialUpper, physics::impact_rotation_detail::rotation(scratch_[goal.upper]), goal.weight,
                mixed))
            return false;
        physics::impact_rotation_detail::write(scratch_[goal.upper], mixed);
        if (!physics::impact_rotation_detail::slerp(
                initialKnee, physics::impact_rotation_detail::rotation(scratch_[goal.knee]), goal.weight,
                mixed))
            return false;
        physics::impact_rotation_detail::write(scratch_[goal.knee], mixed);
        if (!evaluate())
            return false;
        physics::Quaternion parent{};
        if (!parentRotation(goal.foot, parent))
            return false;
        auto target = physics::impact_rotation_detail::product(inverse(parent), orientation);
        if (!physics::impact_rotation_detail::slerp(
                physics::impact_rotation_detail::rotation(scratch_[goal.foot]), target, goal.weight, mixed))
            return false;
        physics::impact_rotation_detail::write(scratch_[goal.foot], mixed);
        if (!evaluate())
            return false;
        bones[goal.upper] = scratch_[goal.upper];
        bones[goal.knee] = scratch_[goal.knee];
        bones[goal.foot] = scratch_[goal.foot];
        return true;
    }
};
} // namespace wild::motion
