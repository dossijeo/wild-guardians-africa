#include "hinge.h"
#include <chrono>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::physics;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-7; };
    RigidBody a{}, b{};
    for (auto *body : {&a, &b}) {
        body->pose.orientation = {0, 0, 0, 1};
        body->inverseMass = 1;
        body->inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
    }
    a.localCenter = {.2, 0, 0};
    b.localCenter = {-.2, 0, 0};
    b.pose.center = {1, 0, 0};
    HingeSetup joint{};
    joint.parent = 0;
    joint.a1 = {.5, .4, 0};
    joint.a2 = {-.5, .4, 0};
    joint.f1 = {0, 0, 0, 1};
    joint.f2 = {0, 0, 0, 1};
    joint.low = -.5;
    joint.high = .5;
    HingeRows rows{};
    check(prepareAnchors(a, b, joint, rows), "prepare anchors");
    check(prepareAngles(a, b, joint, rows), "prepare angular rows");
    for (const auto &row : rows.anchors)
        check(std::isfinite(row.inverse) && row.inverse > 0, "positive anchor inverse");
    a.linear = {1, 0, 0};
    b.linear = {-1, 0, 0};
    solveAnchors(a, b, rows);
    check(a.linear[0] < 1 && b.linear[0] > -1, "anchor impulse opposes relative motion");
    check(std::abs(a.angular[2]) + std::abs(b.angular[2]) > 1e-8, "offset anchors create moment");
    a.linear = b.linear = Point{};
    a.angular = {0, 0, 0};
    b.angular = {1, 0, 0};
    check(prepareAngles(a, b, joint, rows), "free hinge rows");
    solveAngles(a, b, rows, false);
    check(near(b.angular[0] - a.angular[0], 1), "X rotation free without damping");
    solveAngles(a, b, rows, true);
    check(std::abs(b.angular[0] - a.angular[0]) < 1, "X damping slows relative rotation");
    b.pose.orientation = {0, std::sin(.2), 0, std::cos(.2)};
    check(prepareAngles(a, b, joint, rows), "misaligned frame");
    check(std::abs(rows.angles[1].target) + std::abs(rows.angles[2].target) > 1e-8,
          "misalignment correction");
    b.pose.orientation = {std::sin(.6), 0, 0, std::cos(.6)};
    check(prepareAngles(a, b, joint, rows), "over limit frame");

    a.angular = b.angular = Point{};
    solveAngles(a, b, rows, false);
    check(near(b.angular[0] - a.angular[0], -.2 * (1.2 - .5) / FixedStep::seconds),
          "hinge upper limit correction");
    b.pose.orientation = {-std::sin(.6), 0, 0, std::cos(.6)};
    check(prepareAngles(a, b, joint, rows), "lower limit frame");
    a.angular = b.angular = Point{};
    solveAngles(a, b, rows, false);
    check(near(b.angular[0] - a.angular[0], .2 * (1.2 - .5) / FixedStep::seconds),
          "hinge lower limit correction");
    b.pose.orientation = {0, 0, 0, 1};
    check(prepareAngles(a, b, joint, rows), "bounded free frame");
    a.angular = Point{};
    b.angular = {60, 0, 0};
    solveAngles(a, b, rows, false);
    check(near((b.angular[0] - a.angular[0]) * FixedStep::seconds, .5), "predict upper bound");
    check(near(a.angular[0] + b.angular[0], 60), "angular impulse is paired");
    Bodies bodies{};
    Hinges hinges{};
    for (int i = 0; i < 14; i++) {
        bodies[i].pose.orientation = {0, 0, 0, 1};
        bodies[i].pose.center = {0, double(i), 0};
        bodies[i].inverseMass = 1;
        bodies[i].inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
        if (i) {
            auto &h = hinges[i - 1];
            h.parent = i - 1;
            h.a1 = {0, .5, 0};
            h.a2 = {0, -.5, 0};
            h.f1 = h.f2 = {0, 0, 0, 1};
            h.low = -.5;
            h.high = .5;
        }
    }
    Bodies first = bodies, second = bodies;
    FixedStep ca, cb;
    auto step = [&](FixedStep &clock, Bodies &target, std::chrono::nanoseconds ns) {
        check(clock.add(ns), "clock add");
        clock.run(100,
                  [&](std::uint64_t, double) { return articulatedStep(target, hinges, Point{0, -9.81, 0}); });
    };
    for (int i = 0; i < 60; i++)
        step(ca, first, std::chrono::nanoseconds(i == 59 ? 16666706 : 16666666));
    for (int i = 0; i < 10; i++)
        step(cb, second, std::chrono::milliseconds(100));
    check(ca.ticks() == 60 && cb.ticks() == 60, "60 articulated steps");
    for (int i = 0; i < 14; i++)
        for (int k = 0; k < 3; k++)
            check(std::isfinite(first[i].pose.center[k]) &&
                      near(first[i].pose.center[k], second[i].pose.center[k]),
                  "grouping deterministic");
    check(first[0].pose.center[1] < 0, "gravity moves articulation");
    const auto saved = bodies;
    auto invalid = hinges;
    invalid[3].parent = 99;
    check(!articulatedStep(bodies, invalid, Point{0, -9.81, 0}), "invalid parent rejected");
    check(bodies[0].pose.center == saved[0].pose.center && bodies[0].linear == saved[0].linear,
          "invalid parent preserves bodies");
    Point nanGravity{0, std::numeric_limits<double>::quiet_NaN(), 0};
    check(!articulatedStep(bodies, hinges, nanGravity), "nonfinite input rejected");
    check(bodies[0].pose.center == saved[0].pose.center, "nonfinite input preserves bodies");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
