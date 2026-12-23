#pragma once
#include "rise-ground.h"
#include "matrix.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <vector>

namespace wild::motion {
// Allocate once for a concurrent rise. Immutable assets must outlive this workspace.
// A successful output is borrowed until the next sample or reset.
class RiseGrounding {
    const animation::Rig &rig_;
    const animation::SupportAsset &support_;
    std::size_t hip_, node_;
    double duration_, entry_ = 0;
    bool bound_ = false;
    Transform root_{}, model_{};
    std::vector<Transform> local_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> palette_;
    PoseView view_{};

  public:
    RiseGrounding(const animation::MotionAsset &asset, const animation::RecoveryClip &clip,
                  const animation::SupportAsset &support)
        : rig_(asset.rig), support_(support), hip_(clip.hip), node_(0), duration_(clip.duration),
          local_(rig_.boneCount()), world_(rig_.nodeCount()), palette_(rig_.jointCount()) {
        if (clip.species != asset.species || support.species != asset.species ||
            support.jointCount != palette_.size() || support.ground.empty() || !support.feet.empty() ||
            hip_ >= local_.size() || clip.bones != local_.size() || asset.boneNames.at(hip_) != "Hips")
            throw std::invalid_argument("Incompatible recovery support");
        std::size_t bone = 0;
        for (; node_ < world_.size(); ++node_)
            if (rig_.nodes()[node_].bone && bone++ == hip_)
                break;
        if (node_ == world_.size())
            throw std::invalid_argument("Missing recovery hip");
    }
    RiseGrounding(const RiseGrounding &) = delete;
    RiseGrounding &operator=(const RiseGrounding &) = delete;
    void reset() noexcept {
        view_ = {};
        bound_ = false;
    }
    PoseView view() const noexcept { return view_; }
    const JointMatrix *palette() const noexcept { return view_.bones ? palette_.data() : nullptr; }

    // Bind clearance at age zero for each new fall. A failed sample never
    // publishes partially corrected matrices or replaces the entry clearance.
    bool sample(const PoseView &pose, double age, animation::Surface surface, void *context) noexcept {
        view_ = {};
        if (!surface || !std::isfinite(age) || age < 0 || !pose.bones || pose.bones == local_.data() ||
            pose.count != local_.size())
            return false;
        if (age > 0 && (!bound_ || pose.root.v != root_.v || pose.model.v != model_.v))
            return false;
        const std::array<double, 3> origin{pose.root.v[0], pose.root.v[1], pose.root.v[2]};
        std::copy_n(pose.bones, pose.count, local_.data());
        auto result = pose;
        result.bones = local_.data();
        auto evaluate = [&] {
            return rig_.evaluate(result, world_.data(), world_.size(), palette_.data(), palette_.size());
        };
        if (!evaluate())
            return false;
        const auto id = rig_.nodes()[node_].parent;
        const auto parent = id < 0 ? multiply(compose(result.root, true), compose(result.model)) : world_[id];
        if (age > 0) {
            const auto prior = local_[hip_].v;
            if (!orientRise(local_[hip_], parent, world_[node_], origin, age, duration_, surface, context))
                return false;
            if (local_[hip_].v != prior && !evaluate())
                return false;
        }
        double clearance = 0;
        if (!riseClearance(support_, palette_.data(), palette_.size(), origin, surface, context, clearance))
            return false;
        if (age == 0) {
            entry_ = clearance;
            root_ = pose.root;
            model_ = pose.model;
            bound_ = true;
        } else {
            const double dy = riseTarget(entry_, age) - clearance;
            if (!liftRise(local_[hip_], parent, dy) || !evaluate())
                return false;
        }
        view_ = result;
        return true;
    }
};
} // namespace wild::motion
