#pragma once
#include "rise-ground.h"
#include "matrix.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace wild::motion {
// Workspace and returned palette belong to one caller until the next apply.
class BraceGround {
    const animation::Rig &rig_;
    const animation::SupportAsset &recovery_;
    std::size_t hip_ = 0, node_ = 0;
    std::vector<Transform> local_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> working_;
    double lift_ = 0;
    bool ready_ = false;

  public:
    BraceGround(const animation::MotionAsset &asset, const animation::SupportAsset &recovery)
        : rig_(asset.rig), recovery_(recovery), local_(rig_.boneCount()), world_(rig_.nodeCount()),
          working_(rig_.jointCount()) {
        if (asset.species != recovery.species || recovery.jointCount != rig_.jointCount() ||
            recovery.ground.empty() || asset.boneNames.size() != rig_.boneCount())
            throw std::invalid_argument("Invalid brace support");
        std::size_t found = 0;
        for (std::size_t i = 0; i < asset.boneNames.size(); i++) {
            std::string_view name = asset.boneNames[i];
            if (name == "Hips" || name == "mixamorig:Hips" || name == "mixamorig_Hips") {
                hip_ = i;
                found++;
            }
        }
        if (found != 1)
            throw std::invalid_argument("Missing unique brace hip");
        std::size_t index = 0;
        bool located = false;
        for (std::size_t i = 0; i < rig_.nodes().size(); i++)
            if (rig_.nodes()[i].bone) {
                if (index++ == hip_) {
                    node_ = i;
                    located = true;
                    break;
                }
            }
        if (!located)
            throw std::invalid_argument("Missing hip node");
    }
    BraceGround(const BraceGround &) = delete;
    BraceGround &operator=(const BraceGround &) = delete;
    bool apply(Transform root, Transform model, Transform *bones, std::size_t count,
               animation::Surface surface, void *context) noexcept {
        ready_ = false;
        if (!bones || count != local_.size() || !surface)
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
        std::copy_n(bones, count, local_.data());
        const PoseView pose{root, model, local_.data(), count};
        if (!rig_.evaluate(pose, world_.data(), world_.size(), working_.data(), working_.size()))
            return false;
        const std::array<double, 3> origin{root.v[0], root.v[1], root.v[2]};
        double clearance = 0;
        if (!riseClearance(recovery_, working_.data(), working_.size(), origin, surface, context, clearance))
            return false;
        const double lift = std::max(0.0, .01 - clearance);
        if (!std::isfinite(lift))
            return false;
        if (lift > 0) {
            const int parent = rig_.nodes()[node_].parent;
            const Matrix parentWorld =
                parent < 0 ? multiply(compose(root, true), compose(model)) : world_[std::size_t(parent)];
            if (!liftRise(local_[hip_], parentWorld, lift) ||
                !rig_.evaluate(pose, world_.data(), world_.size(), working_.data(), working_.size()))
                return false;
        }
        bones[hip_] = local_[hip_];
        lift_ = lift;
        ready_ = true;
        return true;
    }
    const JointMatrix *palette() const noexcept { return ready_ ? working_.data() : nullptr; }
    double lift() const noexcept { return ready_ ? lift_ : 0; }
};
} // namespace wild::motion
