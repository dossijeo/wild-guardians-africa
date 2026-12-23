#pragma once
#include "limb-ik.h"
#include "../physics/rigid-body.h"
#include "../animation/support.h"
#include <algorithm>
#include <array>
#include <limits>
#include <cmath>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace wild::motion {
// Generic BeastRecovery limb targets. Cached during bind; sample does not allocate.
class BraceGoals {
    using P = physics::Point;
    using Q = physics::Quaternion;
    struct Limb {
        LimbGoal goal{};
        P fallenTarget{}, fallenPole{};
        Q fallenOrientation{};
    };
    const animation::MotionAsset &asset_;
    const animation::SupportAsset &support_;
    std::vector<std::size_t> nodes_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> palette_;
    std::array<std::array<std::size_t, 3>, 4> indices_{};
    std::array<Limb, 4> limbs_{};
    Q modelWorld_{};
    bool ready_ = false;
    static P sub(P a, const P &b) noexcept {
        for (int i = 0; i < 3; ++i)
            a[i] -= b[i];
        return a;
    }
    static double length(const P &p) noexcept { return std::hypot(p[0], p[1], p[2]); }
    static bool unit(P &p) noexcept {
        const double n = length(p);
        if (!std::isfinite(n) || n < 1e-12)
            return false;
        for (auto &v : p)
            v /= n;
        return true;
    }
    static P mix(const P &a, const P &b, double w) noexcept {
        return {a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w};
    }
    static bool finite(const P &p) noexcept {
        for (double v : p)
            if (!std::isfinite(v))
                return false;
        return true;
    }
    bool evaluate(const PoseView &pose) noexcept {
        return asset_.rig.evaluate(pose, world_.data(), world_.size(), palette_.data(), palette_.size());
    }
    P point(std::size_t bone, const Transform &root) const noexcept {
        const auto &m = world_[nodes_[bone]].v;
        return {m[12] + root.v[0], m[13] + root.v[1], m[14] + root.v[2]};
    }
    bool ancestor(std::size_t parent, std::size_t child) const noexcept {
        for (int p = int(child); p >= 0; p = asset_.rig.nodes()[p].parent)
            if (std::size_t(p) == parent)
                return true;
        return false;
    }
    static double smooth(double x) noexcept {
        x = std::clamp(x, 0.0, 1.0);
        return x * x * (3 - 2 * x);
    }

  public:
    BraceGoals(const animation::MotionAsset &asset, const animation::SupportAsset &recovery)
        : asset_(asset), support_(recovery), world_(asset.rig.nodeCount()), palette_(asset.rig.jointCount()) {
        if (asset.species != recovery.species || recovery.jointCount != asset.rig.jointCount() ||
            asset.boneNames.size() != asset.rig.boneCount())
            throw std::invalid_argument("Invalid brace assets");
        for (std::size_t i = 0; i < asset.rig.nodes().size(); ++i)
            if (asset.rig.nodes()[i].bone)
                nodes_.push_back(i);
        if (nodes_.size() != asset.rig.boneCount())
            throw std::invalid_argument("Invalid brace hierarchy");
        const char *names[4][3] = {{"LeftUpLeg", "LeftLeg", "LeftFoot"},
                                   {"RightUpLeg", "RightLeg", "RightFoot"},
                                   {"LeftArm", "LeftForeArm", "LeftHand"},
                                   {"RightArm", "RightForeArm", "RightHand"}};
        for (int i = 0; i < 4; ++i)
            for (int j = 0; j < 3; ++j) {
                std::size_t found = nodes_.size();
                for (std::size_t k = 0; k < asset.boneNames.size(); ++k) {
                    std::string_view n = asset.boneNames[k];
                    if (n.rfind("mixamorig", 0) == 0) {
                        n.remove_prefix(9);
                        if (!n.empty() && (n[0] == ':' || n[0] == '_'))
                            n.remove_prefix(1);
                    }
                    if (n == names[i][j]) {
                        if (found != nodes_.size())
                            throw std::invalid_argument("Duplicate limb bone");
                        found = k;
                    }
                }
                if (found == nodes_.size())
                    throw std::invalid_argument("Missing brace limb");
                indices_[i][j] = found;
            }
    }
    bool bind(const PoseView &standing, const PoseView &fallen, animation::Surface surface,
              void *context) noexcept {
        ready_ = false;
        if (!surface || !standing.bones || !fallen.bones || standing.count != nodes_.size() ||
            fallen.count != nodes_.size() || standing.root.v != fallen.root.v ||
            standing.model.v != fallen.model.v)
            return false;
        for (double v : standing.root.v)
            if (!std::isfinite(v))
                return false;
        std::array<Limb, 4> next{};
        if (!evaluate(fallen))
            return false;
        for (int i = 0; i < 4; ++i) {
            auto &l = next[i];
            auto ids = indices_[i];
            const P upper = point(ids[0], standing.root), knee = point(ids[1], standing.root);
            l.fallenTarget = point(ids[2], standing.root);
            l.fallenPole = sub(knee, upper);
            if (!finite(upper) || !finite(knee) || !finite(l.fallenTarget) || !unit(l.fallenPole) ||
                !localRotation(world_[nodes_[ids[2]]], l.fallenOrientation))
                return false;
        }
        if (!evaluate(standing))
            return false;
        Q root = physics::impact_rotation_detail::rotation(standing.root),
          model = physics::impact_rotation_detail::rotation(standing.model);
        using namespace physics::impact_rotation_detail;
        if (!normalize(root) || !normalize(model))
            return false;
        Q facing = product(root, model);
        if (!normalize(facing))
            return false;
        const P forward = physics::rotateVector(facing, P{0, 0, 1}),
                side = physics::rotateVector(facing, P{1, 0, 0});
        try {
            double clearance = std::numeric_limits<double>::infinity();
            for (int i = 0; i < 4; ++i) {
                auto &g = next[i].goal;
                auto ids = indices_[i];
                g.upper = ids[0];
                g.knee = ids[1];
                g.foot = ids[2];
                const P upper = point(ids[0], standing.root), knee = point(ids[1], standing.root);
                g.target = point(ids[2], standing.root);
                g.length1 = length(sub(knee, upper));
                g.length2 = length(sub(g.target, knee));
                if (!finite(upper) || !finite(knee) || !finite(g.target) || !(g.length1 > 0) ||
                    !(g.length2 > 0) || !localRotation(world_[nodes_[ids[2]]], g.orientation))
                    return false;
                if (i < 2) {
                    double h = surface(context, g.target[0], g.target[2]);
                    if (!std::isfinite(h))
                        return false;
                    clearance = std::min(clearance, g.target[1] - h);
                }
            }
            for (int i = 0; i < 2; ++i) {
                auto &p = next[i].goal.target;
                const double h = surface(context, p[0], p[2]);
                if (!std::isfinite(h))
                    return false;
                p[1] = h + std::max(.05, clearance);
            }
            for (int i = 2; i < 4; ++i) {
                auto &g = next[i].goal;
                const P hand = g.target;
                const double sign = i == 2 ? 1 : -1, reach = g.length1 + g.length2;
                g.target = next[i - 2].goal.target;
                for (int k = 0; k < 3; ++k)
                    g.target[k] += forward[k] * reach * .45 + side[k] * sign * reach * .12;
                double handClearance = .07;
                for (const auto &sample : support_.ground) {
                    int best = 0;
                    for (int k = 1; k < 4; ++k)
                        if (sample.weights[k] > sample.weights[best])
                            best = k;
                    if (sample.joints[best] >= asset_.rig.joints().size())
                        return false;
                    if (!ancestor(nodes_[g.foot], asset_.rig.joints()[sample.joints[best]].node))
                        continue;
                    P pos{};
                    for (int k = 0; k < 4; ++k) {
                        if (sample.joints[k] >= palette_.size() || !std::isfinite(sample.weights[k]))
                            return false;
                        const auto &m = palette_[sample.joints[k]].v;
                        const double w = sample.weights[k];
                        for (int row = 0; row < 3; ++row)
                            pos[row] += w * (m[row] * sample.position[0] + m[4 + row] * sample.position[1] +
                                             m[8 + row] * sample.position[2] + m[12 + row]);
                    }
                    const double y = pos[1] + standing.root.v[1];
                    if (!std::isfinite(y))
                        return false;
                    handClearance = std::max(handClearance, hand[1] - y + .01);
                }
                const double h = surface(context, g.target[0], g.target[2]);
                if (!std::isfinite(h))
                    return false;
                g.target[1] = h + handClearance;
            }
        } catch (...) {
            return false;
        }
        limbs_ = next;
        modelWorld_ = facing;
        ready_ = true;
        return true;
    }
    bool sample(double seconds, std::array<LimbGoal, 4> &goals) const noexcept {
        if (!ready_ || !std::isfinite(seconds) || seconds < 0)
            return false;
        const double t = std::min(seconds / 1.9, 1.0), brace = smooth(t / .42);
        std::array<LimbGoal, 4> next{};
        for (int i = 0; i < 4; ++i) {
            const auto &l = limbs_[i];
            auto &g = next[i];
            g = l.goal;
            g.target = mix(l.fallenTarget, l.goal.target, brace);
            if (!physics::impact_rotation_detail::slerp(l.fallenOrientation, l.goal.orientation, brace,
                                                        g.orientation))
                return false;
            P base = i < 2 ? P{0, 0, 1} : P{i == 2 ? 1.0 : -1.0, 0, -.3};
            if (!unit(base))
                return false;
            base = physics::rotateVector(modelWorld_, base);
            g.pole = mix(l.fallenPole, base, brace);
            if (!unit(g.pole))
                return false;
            g.weight = i < 2 ? 1 - smooth((t - .85) / .15) : 1 - smooth((t - .48) / .3);
            if (!finite(g.target) || !finite(g.pole) || !std::isfinite(g.weight))
                return false;
        }
        goals = next;
        return true;
    }
};
} // namespace wild::motion
