#include "roll-drive.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

using namespace wild::physics;
using namespace wild::physics::impact_rotation_detail;
int main() {
    int failures = 0;
    auto check = [&](bool ok, const char *label) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", label);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-8; };
    const double pi = std::acos(-1.0), dt = 1.0 / 60.0;
    Bodies base{};
    Parts parts{};
    for (std::size_t i = 0; i < base.size(); ++i) {
        base[i].pose.orientation = {0, 0, 0, 1};
        base[i].inverseMass = 1;
        base[i].inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
        parts[i].mass = 1;
        parts[i].radius = 1;
        parts[i].halfHeight = .5;
    }
    {
        Bodies bodies = base;
        RollDrive drive;
        check(drive.start(bodies, axis(0, pi / 4)), "start 90 degree roll");
        check(drive.drive(bodies, parts), "drive 90 degree roll");
        // Web driveRoll: speed=min(2,angle*4), acceleration=(speed-w)*24;
        // world inertia=1, support=m*g*r*2.5, multiplied by dt.
        const double expected = (2 * 24 + 9.81 * 2.5) * dt;
        for (const auto &b : bodies) {
            check(near(b.angular[0], expected) && near(b.angular[1], 0) && near(b.angular[2], 0),
                  "all parts torque and support");
            check(b.pose.center == Point{} && b.pose.orientation == Quaternion{0, 0, 0, 1},
                  "drive leaves pose");
        }
        check(near(drive.error(), pi / 2) && near(drive.speed(), 0), "root error and initial speed");
    }
    {
        Bodies bodies = base;
        RollDrive drive;
        for (auto &b : bodies)
            b.angular = {-20, 0, 0};
        check(drive.start(bodies, axis(0, pi / 4)) && drive.drive(bodies, parts), "saturated drive");
        const double expected = -20 + (80 + 9.81 * 2.5) * dt;
        check(near(bodies[0].angular[0], expected), "acceleration clamp 80 before support");
    }
    {
        Bodies bodies = base;
        RollDrive drive;
        const double angle = .5;
        check(drive.start(bodies, axis(0, angle / 2)) && drive.drive(bodies, parts), "small angle drive");
        // Integral += angle/60, bias=m*g*r*3; support fade=(angle-.1)/.5.
        const double integral = angle * dt, support = 9.81 * 2.5 * ((angle - .1) / .5);
        const double expected = (2 * 24 + support + integral * 9.81 * 3) * dt;
        check(near(bodies[0].angular[0], expected), "short roll integral and faded support");
    }
    {
        Bodies a = base, b = base;
        RollDrive first, second;
        auto target = axis(2, .3), neg = target;
        for (auto &v : neg)
            v = -v;
        check(first.start(a, target) && second.start(b, neg) && first.drive(a, parts) &&
                  second.drive(b, parts),
              "signed orientations accepted");
        for (std::size_t i = 0; i < a.size(); ++i)
            for (int k = 0; k < 3; ++k)
                check(near(a[i].angular[k], b[i].angular[k]), "quaternion sign invariance");
    }
    {
        Bodies bodies = base;
        const auto initial = axis(1, pi / 4), target = axis(0, pi / 4);
        for (auto &b : bodies)
            b.pose.orientation = initial;
        RollDrive drive;
        check(drive.start(bodies, target), "noncommuting start");
        check(drive.drive(bodies, parts), "noncommuting drive");
        const auto inverse = Quaternion{-initial[0], -initial[1], -initial[2], initial[3]};
        const auto delta = product(target, inverse);
        const double ratio = delta[2] / delta[0];
        check(std::abs(bodies[0].angular[0]) > 1e-8 &&
                  near(bodies[0].angular[2] / bodies[0].angular[0], ratio),
              "world delta multiplication order");
    }
    {
        Bodies bodies = base;
        RollDrive drive;
        bodies[0].angular = {0, .3, 0};
        bodies[1].angular = {0, .6, 0};
        bodies[2].angular = {0, 5, 0};
        check(drive.start(bodies, axis(0, .3)) && drive.drive(bodies, parts), "speed test drive");
        check(near(drive.speed(), .6), "speed uses first two only");
    }
    {
        Bodies bodies = base;
        RollDrive drive;
        check(drive.start(bodies, axis(0, .4)), "failure setup");
        bodies.back().angular[2] = std::numeric_limits<double>::quiet_NaN();
        const auto before = bodies;
        check(!drive.drive(bodies, parts), "late nonfinite rejected");
        for (std::size_t i = 0; i + 1 < bodies.size(); ++i)
            check(bodies[i].angular == before[i].angular, "late failure leaves prior velocities");
        check(std::isnan(bodies.back().angular[2]), "late failure preserves last velocity");
    }
    {
        Bodies bodies = base;
        RollDrive drive;
        bodies.front().pose.orientation = axis(1, pi / 4);
        bodies.front().inverseInertia = {.5, 0, 0, 0, 1, 0, 0, 0, 2};
        const auto target = product(axis(0, pi / 4), bodies.front().pose.orientation);
        check(drive.start(bodies, target) && drive.drive(bodies, parts), "anisotropic inertia drive");
        check(near(bodies[0].angular[0], (48 + 2 * 9.81 * 2.5) * dt), "support used local inertia axes");
        check(near(bodies.back().angular[0], (48 + 9.81 * 2.5) * dt),
              "feedback applied inverse inertia twice");
    }
    {
        Bodies bodies = base;
        RollDrive drive;
        check(drive.start(bodies, Quaternion{0, 0, 0, 1}), "identity goal");
        for (int i = 0; i < 9; ++i)
            check(drive.drive(bodies, parts), "stationary drive");
        check(drive.clock().state() == RollState::aligned && !drive.drive(bodies, parts), "terminal drive");
        drive.reset();
        check(!drive.drive(bodies, parts) && drive.clock().ticks() == 0, "inactive drive");
        bodies.back().pose.orientation[3] = 3;
        check(!drive.start(bodies, axis(2, .3)), "malformed body accepted");
    }
    if (!failures)
        std::puts("PASS roll drive");
    return failures ? 1 : 0;
}
