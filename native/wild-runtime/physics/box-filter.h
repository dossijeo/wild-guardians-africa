#pragma once
#include "box-support.h"
#include "terrain-hull.h"
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::physics::box_detail {
// Conservative sphere test in world coordinates. Prepared hull must belong to volume.
inline bool mayTouch(const RigidBody &body, const PartSetup &part, const CollisionVolume &volume,
                     const terrain_detail::TerrainHull &hull, ContactList boxes, bool &candidate) noexcept {
    if (boxes.count && !boxes.data)
        return false;
    bool active = false;
    for (std::size_t i = 0; i < boxes.count; ++i) {
        const auto &box = boxes.data[i];
        if (!box.active)
            continue;
        active = true;
        for (int k = 0; k < 3; ++k)
            if (!std::isfinite(box.min[k]) || !std::isfinite(box.max[k]) || !(box.min[k] < box.max[k]))
                return false;
    }
    if (!active) {
        candidate = false;
        return true;
    }
    for (double v : body.pose.center)
        if (!std::isfinite(v))
            return false;
    double radius;
    if (volume.samples) {
        if (volume.samples < 8 || !hull.count || hull.count > hull.indices.size() ||
            !std::isfinite(hull.radiusBound) || hull.radiusBound < 0 || !std::isfinite(volume.radius) ||
            volume.radius <= 0 || !std::isfinite(volume.halfHeight) || volume.halfHeight < 0)
            return false;
        radius = hull.radiusBound;
    } else {
        if (!std::isfinite(part.radius) || part.radius <= 0 || !std::isfinite(part.halfHeight) ||
            part.halfHeight < 0)
            return false;
        radius = part.radius + part.halfHeight;
    }
    // Invalid rotations must not be hidden by a broad-phase rejection.
    auto rotation = body.pose.orientation;
    if (!impact_rotation_detail::normalize(rotation))
        return false;
    bool found = false;
    for (std::size_t i = 0; i < boxes.count; ++i) {
        const auto &box = boxes.data[i];
        if (!box.active)
            continue;
        bool possible = true;
        for (int k = 0; k < 3; ++k) {
            const double center = body.pose.center[k];
            const double scale =
                std::max({1., std::abs(center), std::abs(box.min[k]), std::abs(box.max[k]), radius});
            const double allowance = radius + .05 + 64 * std::numeric_limits<double>::epsilon() * scale;
            // Overflow leaves the interval unbounded and therefore conservative.
            if (center < box.min[k] && box.min[k] - center > allowance)
                possible = false;
            if (center > box.max[k] && center - box.max[k] > allowance)
                possible = false;
        }
        found = found || possible;
    }
    candidate = found;
    return true;
}
} // namespace wild::physics::box_detail
