#include "rigid-body.h"
#include <cmath>

namespace wild::physics {
bool accelerate(RigidBody &body, const Point &gravity, SolverStep step) noexcept {
    for (double v : gravity)
        if (!std::isfinite(v))
            return false;
    for (double v : body.pose.center)
        if (!std::isfinite(v))
            return false;
    for (double v : body.localCenter)
        if (!std::isfinite(v))
            return false;
    for (double v : body.linear)
        if (!std::isfinite(v))
            return false;
    for (double v : body.angular)
        if (!std::isfinite(v))
            return false;
    if (!std::isfinite(body.angularDamping) || body.angularDamping < 0)
        return false;
    RigidBody next = body;
    if (!impact_rotation_detail::normalize(next.pose.orientation))
        return false;
    const double dt = interval(step);
    const double linearDenom = 1 + .2 * dt, angularDenom = 1 + next.angularDamping * dt;
    if (!std::isfinite(angularDenom) || !(angularDenom > 0))
        return false;
    for (int k = 0; k < 3; k++) {
        next.linear[k] = (next.linear[k] + gravity[k] * dt) / linearDenom;
        next.angular[k] /= angularDenom;
        if (!std::isfinite(next.linear[k]) || !std::isfinite(next.angular[k]))
            return false;
    }
    body = next;
    return true;
}
bool advancePose(RigidBody &body, SolverStep step) noexcept {
    RigidBody next = body;
    if (!impact_rotation_detail::normalize(next.pose.orientation))
        return false;
    Point center = worldCenter(next);
    const double dt = interval(step);
    for (int k = 0; k < 3; k++) {
        center[k] += next.linear[k] * dt;
        if (!std::isfinite(next.linear[k]) || !std::isfinite(next.angular[k]) || !std::isfinite(center[k]))
            return false;
    }
    const double speed = std::hypot(next.angular[0], next.angular[1], next.angular[2]);
    const double half = speed * dt * .5;
    if (!std::isfinite(half))
        return false;
    const double factor = half < 1e-8 ? dt * .5 * (1 - half * half / 6) : std::sin(half) / speed;
    Quaternion delta{next.angular[0] * factor, next.angular[1] * factor, next.angular[2] * factor,
                     std::cos(half)};
    next.pose.orientation = impact_rotation_detail::product(delta, next.pose.orientation);
    if (!impact_rotation_detail::normalize(next.pose.orientation))
        return false;
    const Point offset = rotateVector(next.pose.orientation, next.localCenter);
    for (int k = 0; k < 3; k++) {
        next.pose.center[k] = center[k] - offset[k];
        if (!std::isfinite(next.pose.center[k]))
            return false;
    }
    body = next;
    return true;
}
bool freeStep(RigidBody &body, const Point &gravity) noexcept {
    RigidBody next = body;
    if (!accelerate(next, gravity) || !advancePose(next))
        return false;
    body = next;
    return true;
}
} // namespace wild::physics
