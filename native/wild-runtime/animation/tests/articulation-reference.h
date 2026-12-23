#pragma once
#include "../../physics/hinge.h"
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>

namespace wild::physics {
inline void checkArticulation(const FittedLaunch &fitted, const std::array<BodyMass, 14> &mass,
                              const std::size_t &newCalls) {
    const auto mark = newCalls;
    Bodies bodies{};
    const auto &launch = fitted.launch;
    for (std::size_t i = 0; i < bodies.size(); ++i)
        if (!startBody(launch.parts[i], mass[i], launch.velocity, i == 0 ? launch.torque : Point{},
                       bodies[i]))
            throw std::runtime_error("Articulation start failed");
    const auto initial = worldCenter(bodies[0]);
    double maxAnchor = 0, maxAxis = 0, maxLimit = 0;
    auto finitePoint = [](const Point &p) {
        for (double v : p)
            if (!std::isfinite(v))
                return false;
        return true;
    };
    auto dot = [](const Point &a, const Point &b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
    for (int tick = 0; tick < 60; ++tick) {
        if (!articulatedStep(bodies, launch.hinges, Point{0, -9.81, 0}))
            throw std::runtime_error("Articulated step failed");
        for (const auto &body : bodies) {
            double norm = 0;
            for (double v : body.pose.orientation) {
                if (!std::isfinite(v))
                    throw std::runtime_error("Nonfinite rotation");
                norm += v * v;
            }
            if (std::abs(norm - 1) > 1e-6 || !finitePoint(body.pose.center) || !finitePoint(body.linear) ||
                !finitePoint(body.angular) || !finitePoint(worldCenter(body)))
                throw std::runtime_error("Invalid articulated pose");
        }
        for (std::size_t j = 0; j < launch.hinges.size(); ++j) {
            const auto &h = launch.hinges[j];
            if (h.parent < 0 || static_cast<std::size_t>(h.parent) >= j + 1)
                throw std::runtime_error("Invalid hinge parent");
            const auto &a = bodies[static_cast<std::size_t>(h.parent)];
            const auto &b = bodies[j + 1];
            const Point ar = rotateVector(a.pose.orientation, h.a1),
                        br = rotateVector(b.pose.orientation, h.a2);
            Point delta{};
            for (int k = 0; k < 3; ++k)
                delta[k] = b.pose.center[k] + br[k] - a.pose.center[k] - ar[k];
            const auto qa = impact_rotation_detail::product(a.pose.orientation, h.f1);
            const auto qb = impact_rotation_detail::product(b.pose.orientation, h.f2);
            const Point ax = rotateVector(qa, Point{1, 0, 0}), bx = rotateVector(qb, Point{1, 0, 0});
            const double separation = std::sqrt(dot(delta, delta));
            const double alignment = std::acos(std::clamp(dot(ax, bx), -1.0, 1.0));
            Quaternion inv{-qa[0], -qa[1], -qa[2], qa[3]};
            const auto relative = impact_rotation_detail::product(inv, qb);
            const double angle =
                std::remainder(2 * std::atan2(relative[0], relative[3]), 2 * std::acos(-1.0));
            const double excess = std::max({0.0, h.low - angle, angle - h.high});
            if (!std::isfinite(separation) || !std::isfinite(alignment) || !std::isfinite(excess))
                throw std::runtime_error("Nonfinite hinge measurement");
            maxAnchor = std::max(maxAnchor, separation);
            maxAxis = std::max(maxAxis, alignment);
            maxLimit = std::max(maxLimit, excess);
        }
    }
    const auto final = worldCenter(bodies[0]);
    Point movement{};
    for (int k = 0; k < 3; ++k)
        movement[k] = final[k] - initial[k];
    if (!(dot(movement, movement) > 1e-12))
        throw std::runtime_error("Articulation did not advance");
    if (newCalls != mark)
        throw std::runtime_error("Articulation allocated");
    // Drift budget for the five reference launches during one second of free flight.
    constexpr double halfDegree = 3.14159265358979323846 / 360;
    if (maxAnchor > .001 || maxAxis > halfDegree || maxLimit > halfDegree)
        throw std::runtime_error("Hinge drift exceeds 1 mm or half a degree");
    std::cout << "articulation maxAnchorMeters=" << maxAnchor << " maxAxisRadians=" << maxAxis
              << " maxLimitRadians=" << maxLimit << " newCalls=0\n";
}
} // namespace wild::physics
