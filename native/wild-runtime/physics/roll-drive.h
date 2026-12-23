#pragma once
#include "roll-clock.h"
#include "hinge.h"
#include <algorithm>
#include <array>
#include <cmath>

namespace wild::physics {
// Drive the 14 constrained bodies before each fixed terrain step. Commit together,
// so an invalid body cannot advance the clock or change its neighbours.
class RollDrive {
    std::array<Quaternion, 14> targets_{};
    std::array<Point, 14> integrals_{};
    RollClock clock_{};
    double error_ = 0, speed_ = 0;
    bool active_ = false;
    static double length(const Point &p) noexcept { return std::hypot(p[0], p[1], p[2]); }

  public:
    bool start(const Bodies &bodies, const Quaternion &target) noexcept {
        Quaternion goal = target;
        const double norm = std::hypot(std::hypot(goal[0], goal[1]), std::hypot(goal[2], goal[3]));
        if (!std::isfinite(norm) || std::abs(norm - 1) > .01 || !impact_rotation_detail::normalize(goal))
            return false;
        std::array<Quaternion, 14> rotations{}, targets{};
        for (std::size_t i = 0; i < bodies.size(); i++) {
            rotations[i] = bodies[i].pose.orientation;
            if (std::abs(bodyNorm(rotations[i]) - 1) > 1e-6 ||
                !impact_rotation_detail::normalize(rotations[i]))
                return false;
        }
        auto inverse = rotations[0];
        for (int k = 0; k < 3; k++)
            inverse[k] = -inverse[k];
        auto delta = impact_rotation_detail::product(goal, inverse);
        for (std::size_t i = 0; i < bodies.size(); i++) {
            targets[i] = impact_rotation_detail::product(delta, rotations[i]);
            if (!impact_rotation_detail::normalize(targets[i]))
                return false;
        }
        targets_ = targets;
        integrals_ = {};
        clock_.reset();
        error_ = speed_ = 0;
        active_ = true;
        return true;
    }
    bool drive(Bodies &bodies, const Parts &parts, bool blocked = false) noexcept {
        if (!active_ || clock_.state() != RollState::running)
            return false;
        std::array<Point, 14> angular{};
        auto integral = integrals_;
        double rootError = 0, rootSpeed = 0;
        constexpr double dt = FixedStep::seconds;
        for (std::size_t i = 0; i < bodies.size(); i++) {
            auto orientation = bodies[i].pose.orientation;
            if (std::abs(bodyNorm(orientation) - 1) > 1e-6 || !impact_rotation_detail::normalize(orientation))
                return false;
            for (double v : bodies[i].angular)
                if (!std::isfinite(v))
                    return false;
            for (double v : bodies[i].inverseInertia)
                if (!std::isfinite(v))
                    return false;
            if (!std::isfinite(parts[i].mass) || parts[i].mass <= 0 || !std::isfinite(parts[i].radius) ||
                parts[i].radius < 0)
                return false;
            for (int k = 0; k < 3; k++)
                orientation[k] = -orientation[k];
            auto q = impact_rotation_detail::product(targets_[i], orientation);
            if (!impact_rotation_detail::normalize(q))
                return false;
            const double sign = q[3] < 0 ? -1 : 1, sine = std::hypot(q[0], q[1], q[2]),
                         angle = 2 * std::atan2(sine, std::abs(q[3]));
            const double velocity = length(bodies[i].angular), desired = std::min(2.0, angle * 4),
                         factor = sine > 1e-8 ? sign * desired / sine : 0;
            Point acceleration{};
            for (int k = 0; k < 3; k++)
                acceleration[k] = (q[k] * factor - bodies[i].angular[k]) * 24;
            const double mag = length(acceleration);
            if (!std::isfinite(mag) || !std::isfinite(velocity) || !std::isfinite(angle))
                return false;
            const double clamp = std::min(1.0, 80 / (mag > 0 ? mag : 1));
            for (auto &v : acceleration)
                v *= clamp;
            if (angle < .9 && velocity < .8 && sine > 1e-8) {
                const double gain = sign * angle * dt / sine;
                for (int k = 0; k < 3; k++)
                    integral[i][k] += q[k] * gain;
                const double magnitude = length(integral[i]);
                if (!std::isfinite(magnitude))
                    return false;
                const double limit = std::min(1.0, .6 / (magnitude > 0 ? magnitude : 1));
                for (auto &v : integral[i])
                    v *= limit;
            }
            const double bias = parts[i].mass * 9.81 * parts[i].radius * 3;
            const double support = sine > 1e-8 ? sign * parts[i].mass * 9.81 * parts[i].radius * 2.5 *
                                                     std::min(1.0, std::max(0.0, angle - .1) / .5) / sine
                                               : 0;
            Point torque{};
            for (int k = 0; k < 3; k++)
                torque[k] = q[k] * support + integral[i][k] * bias;
            // Feedback already specifies acceleration. Only the support and integral
            // torques require multiplication by the world inverse inertia.
            const auto response = worldInverseInertia(bodies[i], torque);
            for (int k = 0; k < 3; k++) {
                angular[i][k] = bodies[i].angular[k] + (acceleration[k] + response[k]) * dt;
                if (!std::isfinite(angular[i][k]))
                    return false;
            }
            if (i < 2) {
                rootError = std::max(rootError, angle);
                rootSpeed = std::max(rootSpeed, velocity);
            }
        }
        RollClock clock = clock_;
        if (!clock.step(rootError, rootSpeed, blocked))
            return false;
        for (std::size_t i = 0; i < bodies.size(); ++i)
            bodies[i].angular = angular[i];
        integrals_ = integral;
        clock_ = clock;
        error_ = rootError;
        speed_ = rootSpeed;
        return true;
    }
    const RollClock &clock() const noexcept { return clock_; }
    double error() const noexcept { return error_; }
    double speed() const noexcept { return speed_; }
    void reset() noexcept {
        active_ = false;
        targets_ = {};
        integrals_ = {};
        clock_.reset();
        error_ = speed_ = 0;
    }
};
} // namespace wild::physics
