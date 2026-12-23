#pragma once
#include "contact-offset.h"
#include "plane-contact.h"
#include <cmath>
#include <limits>

namespace wild::physics {
namespace box_detail {
// Body support depends on the pose, not on the number of nearby structures.
struct Extents {
    std::array<Point, 3> low{}, high{};
};
inline bool project(const RigidBody &body, const PartSetup &part, const CollisionVolume &volume,
                    Extents &out) noexcept {
    PartSetup current = part;
    current.body = body.pose;
    for (int axis = 0; axis < 3; ++axis) {
        Point direction{};
        direction[axis] = -1;
        if (!supportPoint(current, volume, direction, out.low[axis]))
            return false;
        direction[axis] = 1;
        if (!supportPoint(current, volume, direction, out.high[axis]))
            return false;
    }
    return true;
}
// Axis-aligned faces conservatively approximate corner contacts: overlapping
// projected intervals can report contact even when rounded shapes miss a corner.
inline bool contact(const Extents &bounds, const ContactBox &box, GroundPlane &face, Point &point,
                    bool &touching) noexcept {
    if (!box.active) {
        touching = false;
        return true;
    }
    for (int k = 0; k < 3; ++k)
        if (!std::isfinite(box.min[k]) || !std::isfinite(box.max[k]) || !(box.min[k] < box.max[k]))
            return false;
    double best = -std::numeric_limits<double>::infinity();
    Point chosen{}, normal{};
    double height = 0;
    for (int axis = 0; axis < 3; ++axis) {
        const auto &low = bounds.low[axis], &high = bounds.high[axis];
        const double positiveGap = low[axis] - box.max[axis];
        const double negativeGap = box.min[axis] - high[axis];
        if (!std::isfinite(positiveGap) || !std::isfinite(negativeGap))
            return false;
        // Strict comparison preserves the first face in +X,-X,+Y,-Y,+Z,-Z order.
        if (positiveGap > best) {
            best = positiveGap;
            chosen = low;
            normal = {};
            normal[axis] = 1;
            height = box.max[axis];
        }
        if (negativeGap > best) {
            best = negativeGap;
            chosen = high;
            normal = {};
            normal[axis] = -1;
            height = -box.min[axis];
        }
    }
    if (best > .05) {
        touching = false;
        return true;
    }
    GroundPlane result{};
    result.normal = normal;
    result.height = height;
    result.skin = .05;
    face = result;
    point = chosen;
    touching = true;
    return true;
}
} // namespace box_detail
inline bool boxSupport(const RigidBody &body, const PartSetup &part, const CollisionVolume &volume,
                       const ContactBox &box, GroundPlane &face, Point &point, bool &touching) noexcept {
    box_detail::Extents bounds{};
    return (!box.active || box_detail::project(body, part, volume, bounds)) &&
           box_detail::contact(bounds, box, face, point, touching);
}
} // namespace wild::physics
