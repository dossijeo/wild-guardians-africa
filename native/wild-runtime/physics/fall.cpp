#include "fall.h"
#include <cmath>

namespace wild::physics {
bool startFall(const FittedLaunch &fit, Bodies &out) noexcept {
    // Child i+1 must reference an earlier segment, as in articulated-step.
    for (std::size_t i = 0; i < fit.launch.hinges.size(); ++i) {
        const int parent = fit.launch.hinges[i].parent;
        if (parent < 0 || static_cast<std::size_t>(parent) > i)
            return false;
    }
    Bodies next{};
    for (std::size_t i = 0; i < next.size(); ++i) {
        BodyMass mass{};
        const Point torque = i == 0 ? fit.launch.torque : Point{};
        if (!bodyMass(fit.launch.parts[i], fit.volumes[i], mass) ||
            !startBody(fit.launch.parts[i], mass, fit.launch.velocity, torque, next[i]))
            return false;
    }
    out = next;
    return true;
}
bool fallSnapshot(const Bodies &bodies, BodySnapshot &out) noexcept {
    BodySnapshot next{};
    for (std::size_t i = 0; i < bodies.size(); ++i) {
        const auto &pose = bodies[i].pose;
        for (double v : pose.center)
            if (!std::isfinite(v))
                return false;
        for (double v : pose.orientation)
            if (!std::isfinite(v))
                return false;
        const double norm = bodyNorm(pose.orientation);
        if (!std::isfinite(norm) || std::abs(norm - 1.0) > 1e-6)
            return false;
        next[i] = pose;
    }
    out = next;
    return true;
}
} // namespace wild::physics
