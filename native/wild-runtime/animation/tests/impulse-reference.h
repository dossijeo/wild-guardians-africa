#pragma once
#include "../../physics/rigid-body.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <iostream>

namespace wild::physics {
struct ImpulseComparison {
    double center = 0, angular = 0, linear = 0, geometryCenter = 0, geometryAngular = 0;
    void check(const Launch &launch, std::size_t i, const BodyMass &props, const nlohmann::json &ref,
               const std::size_t &newCalls) {
        RigidBody body{};
        const auto mark = newCalls;
        if (!startBody(launch.parts[i], props, launch.velocity, i == 0 ? launch.torque : Point{}, body))
            throw std::runtime_error("Body launch failed");
        const Point initial = worldCenter(body), v = body.linear, w = body.angular;
        for (int step = 0; step < 60; ++step)
            if (!freeStep(body, {0, -9.81, 0}))
                throw std::runtime_error("Free body step failed");
        const Point final = worldCenter(body);
        if (newCalls != mark)
            throw std::runtime_error("Free motion allocated");
        const double damping = 1 / (1 + .2 * FixedStep::seconds);
        const double sum = damping * (1 - std::pow(damping, 60)) / (1 - damping);
        // Closed form of the damped velocity sum, independent of body orientation.
        for (int k = 0; k < 3; ++k) {
            const double terminal = k == 1 ? -9.81 / .2 : 0;
            const double expected =
                initial[k] + FixedStep::seconds * (60 * terminal + (v[k] - terminal) * sum);
            if (!(std::abs(final[k] - expected) < 1e-10))
                throw std::runtime_error("Center of mass drift");
        }
        if (!(std::abs(bodyNorm(body.pose.orientation) - 1) < 1e-12))
            throw std::runtime_error("Rotation drift");
        const auto difference = [](const Point &value, const nlohmann::json &reference,
                                   bool relative = false) {
            const auto r = reference.get<Point>();
            const double n = std::hypot(value[0] - r[0], value[1] - r[1], value[2] - r[2]);
            const double norm = std::hypot(r[0], r[1], r[2]);
            if (!std::isfinite(n) || !std::isfinite(norm))
                throw std::runtime_error("Invalid impulse reference");
            return relative && norm > 0 ? n / norm : n;
        };
        const auto &target = ref.at("impulses").at(i);
        const auto &geo = ref.at("geometryImpulses").at(i);
        center = std::max(center, difference(initial, target.at("worldCenter")));
        linear = std::max(linear, difference(v, target.at("linear")));
        angular = std::max(angular, difference(w, target.at("angular"), true));
        geometryCenter = std::max(geometryCenter, difference(initial, geo.at("worldCenter")));
        geometryAngular = std::max(geometryAngular, difference(w, geo.at("angular"), true));
    }
    void report() const {
        std::cout << "freeSteps=840 impulseNewCalls=0 comDelta=" << center << " vDelta=" << linear
                  << " wRelative=" << angular << " solidCOM=" << geometryCenter
                  << " solidWRelative=" << geometryAngular << " ";
        if (center > .00025 || linear > 1e-6 || angular > .005 || geometryCenter > 1e-7 ||
            geometryAngular > 1e-6)
            throw std::runtime_error("Impulse mismatch");
    }
};
} // namespace wild::physics
