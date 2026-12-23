#pragma once
#include "../../physics/plane-contact.h"
#include <algorithm>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>

namespace wild::physics {
inline void checkPlaneDrop(double skin, const FittedLaunch &fitted, const std::array<BodyMass, 14> &mass,
                           const std::size_t &newCalls) {
    const auto mark = newCalls;
    Bodies bodies{};
    for (std::size_t i = 0; i < bodies.size(); ++i)
        if (!startBody(fitted.launch.parts[i], mass[i], fitted.launch.velocity,
                       i == 0 ? fitted.launch.torque : Point{}, bodies[i]))
            throw std::runtime_error("Plane test start failed");
    const auto initial = worldCenter(bodies[0]);
    auto support = [&](std::size_t i) {
        auto part = fitted.launch.parts[i];
        part.body = bodies[i].pose;
        Point p{};
        if (!supportPoint(part, fitted.volumes[i], Point{0, -1, 0}, p) || !std::isfinite(p[0]) ||
            !std::isfinite(p[1]) || !std::isfinite(p[2]))
            throw std::runtime_error("Invalid support point");
        return p;
    };
    double bottom = std::numeric_limits<double>::infinity();
    for (std::size_t i = 0; i < bodies.size(); ++i)
        bottom = std::min(bottom, support(i)[1]);
    GroundPlane plane{};
    plane.skin = skin;
    plane.height = bottom - 1;
    double maxPenetration = 0, maxAnchor = 0, finalSpeedSum = 0;
    bool realContact = false;
    constexpr int ticks = 480;
    for (int tick = 0; tick < ticks; ++tick) {
        if (!planeStep(bodies, fitted, plane, Point{0, -9.81, 0}))
            throw std::runtime_error("Plane step failed");
        for (std::size_t i = 0; i < bodies.size(); ++i) {
            const auto &b = bodies[i];
            double qnorm = 0, speed2 = 0;
            for (double v : b.pose.orientation) {
                if (!std::isfinite(v))
                    throw std::runtime_error("Nonfinite rotation");
                qnorm += v * v;
            }
            for (double v : b.pose.center)
                if (!std::isfinite(v))
                    throw std::runtime_error("Nonfinite position");
            for (double v : b.angular)
                if (!std::isfinite(v))
                    throw std::runtime_error("Nonfinite angular velocity");
            for (double v : b.linear) {
                if (!std::isfinite(v))
                    throw std::runtime_error("Nonfinite velocity");
                speed2 += v * v;
            }
            if (std::abs(qnorm - 1) > 1e-6 || !std::isfinite(speed2))
                throw std::runtime_error("Invalid pose or speed");
            if (tick >= ticks - 60)
                finalSpeedSum += std::sqrt(speed2);
            const double gap = support(i)[1] - plane.height;
            maxPenetration = std::max(maxPenetration, -gap);
            if (gap - skin <= 1e-4)
                realContact = true;
        }
        for (std::size_t j = 0; j < fitted.launch.hinges.size(); ++j) {
            const auto &h = fitted.launch.hinges[j];
            if (h.parent < 0 || static_cast<std::size_t>(h.parent) >= j + 1)
                throw std::runtime_error("Invalid hinge parent");
            const auto &a = bodies[static_cast<std::size_t>(h.parent)];
            const auto &b = bodies[j + 1];
            const auto ar = rotateVector(a.pose.orientation, h.a1),
                       br = rotateVector(b.pose.orientation, h.a2);
            double distance2 = 0;
            for (int k = 0; k < 3; ++k) {
                const double d = b.pose.center[k] + br[k] - a.pose.center[k] - ar[k];
                distance2 += d * d;
            }
            if (!std::isfinite(distance2))
                throw std::runtime_error("Nonfinite hinge distance");
            maxAnchor = std::max(maxAnchor, std::sqrt(distance2));
        }
    }
    const auto final = worldCenter(bodies[0]);
    double movement2 = 0;
    for (int k = 0; k < 3; ++k) {
        const double d = final[k] - initial[k];
        movement2 += d * d;
    }
    if (!(movement2 > 1e-12))
        throw std::runtime_error("No movement");
    if (!realContact)
        throw std::runtime_error("No plane contact at configured skin within 0.1 mm");
    // Check end-of-tick positions after stabilization, not within the substeps.
    // The last second should have lost most of the speed of a 1 m drop.
    if (maxPenetration > .0001 || maxAnchor > .001 || initial[1] - final[1] < .5 ||
        finalSpeedSum / (60 * bodies.size()) > .2)
        throw std::runtime_error("Unstable articulated landing");
    if (newCalls != mark)
        throw std::runtime_error("Plane test allocated");
    std::cout << "plane ticks=" << ticks << " skin=" << skin << " maxPenetrationMeters=" << maxPenetration
              << " maxAnchorMeters=" << maxAnchor
              << " finalMeanSpeed=" << finalSpeedSum / (60 * bodies.size())
              << " descent=" << initial[1] - final[1] << " contactToleranceMeters=0.0001 newCalls=0\n";
}
inline void checkPlane(const FittedLaunch &fitted, const std::array<BodyMass, 14> &mass,
                       const std::size_t &newCalls) {
    checkPlaneDrop(0, fitted, mass, newCalls);
    checkPlaneDrop(GroundPlane{}.skin, fitted, mass, newCalls);
}
} // namespace wild::physics
