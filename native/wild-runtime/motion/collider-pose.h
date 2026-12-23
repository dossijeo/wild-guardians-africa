#pragma once
#include "matrix.h"
#include "../physics/collider-asset.h"
#include "../physics/collider-shape.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
namespace wild::motion {
struct CollisionVolume {
    physics::Point offset{};
    double radius = 0, halfHeight = 0;
    std::array<physics::Point, 96> hull{};
    std::size_t samples = 0;
};
using CollisionVolumes = std::array<CollisionVolume, 14>;

// One workspace per concurrent fit. Both immutable assets must outlive the workspace.
class ColliderPose {
    const animation::Rig &rig_;
    const physics::ColliderAsset &asset_;
    std::vector<Matrix> palette_;
    std::vector<physics::Point> points_;
    std::vector<double> scratch_;

  public:
    ColliderPose(const animation::MotionAsset &model, const physics::ColliderAsset &asset)
        : rig_(model.rig), asset_(asset), palette_(rig_.jointCount()) {
        if (model.species != asset.species || rig_.jointCount() != asset.jointCount)
            throw std::invalid_argument("Collider model mismatch");
        std::size_t maxGroup = 0;
        for (const auto &g : asset.groups)
            maxGroup = std::max(maxGroup, g.size());
        points_.resize(maxGroup);
        scratch_.resize(maxGroup);
    }

    // Node matrices exclude root translation. Segment endpoints include it.
    // Caller owns unpublished output. Discard the whole result on failure.
    bool fit(const Matrix *world, std::size_t count, const physics::Point &origin,
             const physics::BodyFrame &frame, CollisionVolumes &out) noexcept {
        if (!world || count < rig_.nodeCount())
            return false;
        for (std::size_t j = 0; j < palette_.size(); j++) {
            const auto &joint = rig_.joints()[j];
            auto &m = palette_[j];
            m = multiply(world[joint.node], joint.inverseBind);
            for (int k = 0; k < 3; ++k)
                m.v[12 + k] += origin[k];
            for (double v : m.v)
                if (!std::isfinite(v))
                    return false;
        }
        for (std::size_t i = 0; i < out.size(); ++i) {
            const auto &group = asset_.groups[i];
            if (!physics::sampleGroup(group.data(), group.size(), palette_.data(), palette_.size(), frame[i],
                                      points_.data(), points_.size()))
                return false;
            physics::ColliderShape shape;
            if (!physics::fitCollider(points_.data(), group.size(), scratch_.data(), scratch_.size(), shape))
                return false;
            auto &v = out[i];
            if (!shape.samples) {
                v = {};
                continue;
            }
            v.offset = shape.offset;
            v.radius = shape.radius;
            v.halfHeight = shape.halfHeight;
            v.samples = shape.samples;
            for (std::size_t k = 0; k < v.hull.size(); k++)
                v.hull[k] = points_[shape.hull[k]];
        }
        return true;
    }
};
} // namespace wild::motion
