#pragma once
#include "hinge.h"
#include <array>
#include <cmath>

namespace wild::physics {
// Reapply launch velocity while retaining each body's physical pose and motion state.
inline bool reimpulse(Bodies &bodies, const LaunchInput &input) noexcept {
    LaunchImpulse impulse{};
    if (!prepareImpulse(input, impulse))
        return false;
    for (const auto &body : bodies) {
        if (!std::isfinite(body.inverseMass) || body.inverseMass <= 0 ||
            !std::isfinite(body.angularDamping) || body.angularDamping < 0)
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
        for (double v : body.inverseInertia)
            if (!std::isfinite(v))
                return false;
        const auto &q = body.pose.orientation;
        const double n = std::hypot(std::hypot(q[0], q[1]), std::hypot(q[2], q[3]));
        if (!std::isfinite(n) || std::abs(n - 1) > 1e-6)
            return false;
    }
    const Point delta = worldInverseInertia(bodies[0], impulse.torque);
    Point angular = bodies[0].angular;
    for (int k = 0; k < 3; k++) {
        angular[k] += delta[k];
        if (!std::isfinite(delta[k]) || !std::isfinite(angular[k]))
            return false;
    }
    for (auto &body : bodies)
        body.linear = impulse.velocity;
    bodies[0].angular = angular;
    return true;
}
} // namespace wild::physics
