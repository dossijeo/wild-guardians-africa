#pragma once
#include "../animation/support.h"
#include "../physics/rigid-body.h"
#include <cmath>

namespace wild::motion {
// Rebase standing origin from the root segment and align its heading after roll.
inline bool rollRoot(const PoseView &standing, const physics::BodyFrame &captured,
                     const physics::BodyState &pelvis, double yaw, animation::Surface surface, void *context,
                     Transform &out) noexcept {
    if (!surface || !std::isfinite(yaw) || !std::isfinite(captured[0].length) || captured[0].length <= 0)
        return false;
    for (double v : standing.root.v)
        if (!std::isfinite(v))
            return false;
    for (double v : captured[0].start)
        if (!std::isfinite(v))
            return false;
    for (double v : pelvis.center)
        if (!std::isfinite(v))
            return false;
    using namespace physics::impact_rotation_detail;
    auto root = rotation(standing.root);
    auto segment = pelvis.orientation;
    if (!normalize(root) || !normalize(segment))
        return false;
    const auto offset = physics::rotateVector(segment, physics::Point{0, -captured[0].length * .5, 0});
    const double x = pelvis.center[0] + offset[0] - (captured[0].start[0] - standing.root.v[0]);
    const double z = pelvis.center[2] + offset[2] - (captured[0].start[2] - standing.root.v[2]);
    if (!std::isfinite(x) || !std::isfinite(z))
        return false;
    double y;
    try {
        y = surface(context, x, z);
    } catch (...) {
        return false;
    }
    if (!std::isfinite(y))
        return false;
    auto aligned = product(axis(1, yaw * .5), root);
    if (!normalize(aligned))
        return false;
    Transform result = standing.root;
    result.v[0] = x;
    result.v[1] = y;
    result.v[2] = z;
    write(result, aligned);
    for (double v : result.v)
        if (!std::isfinite(v))
            return false;
    out = result;
    return true;
}
} // namespace wild::motion
