#pragma once
#include "../animation/recovery.h"
#include "../physics/body-snapshot.h"
#include "../physics/roll-orientation.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <vector>

namespace wild::motion {
// Assets and clip outlive this scratch owner. No input or output pointer is retained.
class RollTarget {
    const animation::MotionAsset &asset_;
    const animation::RecoveryClip &clip_;
    std::vector<Transform> sampled_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> palette_;

  public:
    RollTarget(const animation::MotionAsset &asset, const animation::RecoveryClip &clip)
        : asset_(asset), clip_(clip), sampled_(asset.rig.boneCount()), world_(asset.rig.nodeCount()),
          palette_(asset.rig.jointCount()) {
        if (clip.species != asset.species || clip.bones != sampled_.size() || !clip.bones ||
            !std::isfinite(clip.duration) || clip.duration <= 0)
            throw std::invalid_argument("Incompatible roll recovery asset");
    }
    RollTarget(const RollTarget &) = delete;
    RollTarget &operator=(const RollTarget &) = delete;
    bool prepare(const PoseView &standing, const physics::Links &links, const physics::BodyFrame &frame,
                 const physics::Quaternion &fallen, physics::RollOrientation &out) noexcept {
        if (!standing.bones || standing.count != sampled_.size())
            return false;
        for (double v : standing.root.v)
            if (!std::isfinite(v))
                return false;
        for (double v : standing.model.v)
            if (!std::isfinite(v))
                return false;
        // At entry end the fallen contribution is zero. Both read-only inputs
        // can share the same fallback. Output is always separate.
        if (!animation::sampleRecovery(clip_, .65, standing.bones, standing.bones, sampled_.data(),
                                       sampled_.size()))
            return false;
        PoseView preview{standing.root, standing.model, sampled_.data(), sampled_.size()};
        if (!asset_.rig.evaluate(preview, world_.data(), world_.size(), palette_.data(), palette_.size()))
            return false;
        const physics::Point origin{standing.root.v[0], standing.root.v[1], standing.root.v[2]};
        physics::BodySnapshot bodies{};
        if (!physics::snapshotBodies(links, world_.data(), world_.size(), origin, frame, bodies))
            return false;
        physics::RollOrientation result{};
        if (!physics::rollOrientation(fallen, bodies[0].orientation, result))
            return false;
        out = result;
        return true;
    }
};
} // namespace wild::motion
