#include "rigid-body.h"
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
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-8; };
    const double h = std::sqrt(.5);
    PartSetup part{};
    part.body.center = {1, 2, 3};
    part.body.orientation = {0, 0, h, h};
    part.angularDamping = 0;
    part.mass = 2;
    BodyMass mass{};
    mass.mass = 2;
    mass.center = {1, 0, 0};
    mass.inertia = {2, 1, 0, 1, 2, 0, 0, 0, 4};
    RigidBody body{};
    check(startBody(part, mass, Point{0, 0, 0}, Point{1, 0, 0}, body), "start body");
    auto center = worldCenter(body);
    check(near(center[0], 1) && near(center[1], 3) && near(center[2], 3), "rotated center offset");
    auto inertia = worldInverseInertia(body, Point{1, 0, 0});
    check(near(inertia[0], 2.0 / 3) && near(inertia[1], 1.0 / 3), "rotated non-diagonal inverse tensor");
    check(near(body.angular[0], inertia[0]) && near(body.angular[1], inertia[1]), "angular impulse");
    RigidBody spin = body;
    spin.angular = {std::acos(-1.) / 2, 0, 0};
    for (int k = 0; k < 60; ++k)
        check(freeStep(spin, Point{}), "spin without gravity");
    check(near(spin.pose.center[0], 1) && near(spin.pose.center[1], 3) && near(spin.pose.center[2], 2),
          "world rotation about offset mass center");
    spin.angular = {1e-12, 0, 0};
    check(freeStep(spin, Point{}) && near(worldCenter(spin)[2], 3), "small angular velocity");
    auto saved = body;
    BodyMass bad = mass;
    bad.inertia = {0, 0, 0, 0, 0, 0, 0, 0, 0};
    check(!startBody(part, bad, Point{}, Point{}, body), "singular inertia rejected");
    check(body.pose.center == saved.pose.center && body.angular == saved.angular, "failed start unchanged");
    bad = mass;
    bad.mass = 1;
    check(!startBody(part, bad, Point{}, Point{}, body), "inconsistent mass rejected");
    bad = mass;
    bad.inertia[1] = 0;
    check(!startBody(part, bad, Point{}, Point{}, body), "asymmetric tensor rejected");
    body.linear[0] = std::numeric_limits<double>::quiet_NaN();
    const auto invalidPose = body.pose;
    check(!freeStep(body, Point{0, -9.81, 0}) && body.pose.center == invalidPose.center &&
              body.pose.orientation == invalidPose.orientation,
          "nonfinite step unchanged");
    body = saved;
    RigidBody a = body, b = body;
    FixedStep ca, cb;
    auto advance = [&](FixedStep &clock, RigidBody &target, std::chrono::nanoseconds ns) {
        check(clock.add(ns), "clock add");
        clock.run(100, [&](std::uint64_t, double) { return freeStep(target, Point{0, -9.81, 0}); });
    };
    for (int i = 0; i < 60; i++)
        advance(ca, a, std::chrono::nanoseconds(i == 59 ? 16666706 : 16666666));
    for (int i = 0; i < 10; i++)
        advance(cb, b, std::chrono::milliseconds(100));
    check(ca.ticks() == 60 && cb.ticks() == 60, "same sixty steps");
    for (int i = 0; i < 3; i++) {
        check(near(a.pose.center[i], b.pose.center[i]), "grouping position");
        check(near(a.linear[i], b.linear[i]), "grouping velocity");
    }
    for (int i = 0; i < 4; i++)
        check(near(a.pose.orientation[i], b.pose.orientation[i]), "grouping rotation");
    double norm = 0;
    for (double v : a.pose.orientation)
        norm += v * v;
    check(near(norm, 1), "quaternion normalized");
    const auto finalCenter = worldCenter(a);
    check(finalCenter[1] < center[1] && a.linear[1] < 0, "gravity advances center");
    check(std::abs(a.pose.center[0] - finalCenter[0]) + std::abs(a.pose.center[1] - finalCenter[1]) > 1e-4,
          "offset retained during rotation");
    BodyMass sphere{};
    sphere.mass = 2;
    sphere.center = {0, 0, 0};
    sphere.inertia = {.8, 0, 0, 0, .8, 0, 0, 0, .8};
    check(startBody(part, sphere, Point{}, Point{0, 0, 0}, body), "sphere inertia accepted");
    check(near(body.inverseMass, .5), "sphere inverse mass");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
