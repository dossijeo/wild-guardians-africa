#include "plane-contact.h"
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
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    RigidBody body{};
    body.pose.orientation = {0, 0, 0, 1};
    body.pose.center = {0, .95, 0};
    body.inverseMass = 1;
    body.inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
    body.linear = {1, -2, 1};
    PartSetup part{};
    part.radius = 1;
    part.halfHeight = 0;
    part.mass = 1;
    part.body = body.pose;
    CollisionVolume volume{};
    GroundPlane plane{};
    PlaneContact contact{};
    check(prepareContact(body, part, volume, plane, contact), "sphere contact preparation");
    check(std::isfinite(contact.gap) && contact.gap <= .05 && contact.normal.inverse > 0,
          "sphere proximity and effective mass");
    const auto old = body.linear;
    solveContact(body, contact);
    check(body.linear[1] > old[1] && contact.normalImpulse >= 0, "normal reaction");
    check(std::hypot(body.linear[0], body.linear[2]) < std::hypot(old[0], old[2]),
          "diagonal friction slows motion");
    check(std::hypot(contact.friction1, contact.friction2) <= contact.mu * contact.normalImpulse + 1e-6,
          "friction impulse bounded");
    RigidBody sliding = body;
    sliding.linear = {1, -2, 1};
    GroundPlane frictionless = plane;
    frictionless.friction = 0;
    PlaneContact noFriction{};
    check(prepareContact(sliding, part, volume, frictionless, noFriction), "zero friction prepare");
    solveContact(sliding, noFriction);
    check(near(sliding.linear[0], 1) && near(sliding.linear[2], 1),
          "zero friction preserves tangential speed");
    RigidBody leaving = body;
    leaving.pose.center = {0, 3, 0};
    leaving.linear = {0, 1, 0};
    PlaneContact separated{};
    check(prepareContact(leaving, part, volume, plane, separated), "separated prepare");
    const auto velocity = leaving.linear;
    solveContact(leaving, separated);
    check(leaving.linear == velocity, "separated body receives no impulse");
    RigidBody bouncing = leaving;
    bouncing.pose.center[1] = 1;
    bouncing.linear[1] = -4;
    GroundPlane floor = plane;
    floor.skin = 0;
    floor.restitution = .5;
    PlaneContact rebound{};
    check(prepareContact(bouncing, part, volume, floor, rebound), "bounce prep");
    for (int i = 0; i < 12; i++)
        solveContact(bouncing, rebound);
    check(near(bouncing.linear[1], 2) && near(rebound.normalImpulse, 6), "bounce survives repeated sweeps");
    bouncing.linear[1] += 3;
    solveContact(bouncing, rebound);
    check(near(rebound.normalImpulse, 3), "accumulated normal impulse can decrease");
    bouncing.pose.center[1] = 1.01;
    bouncing.linear[1] = -3;
    check(prepareContact(bouncing, part, volume, floor, rebound), "speculative contact");
    solveContact(bouncing, rebound);
    check(near(bouncing.linear[1] * FixedStep::seconds, -.01), "predict impact without early bounce");
    const double q = std::sqrt(.5);
    GroundPlane slope = plane;
    slope.normal = {q, q, 0};
    body.pose.center = {q * .9, q * .9, 0};
    body.linear = {-q, -q, 0};
    PlaneContact tilted{};
    check(prepareContact(body, part, volume, slope, tilted), "sloped plane");
    const double before = body.linear[0] * q + body.linear[1] * q;
    solveContact(body, tilted);
    check(body.linear[0] * q + body.linear[1] * q > before, "sloped normal response");
    part.halfHeight = .5;
    body.pose.center = {0, 1.4, 0};
    body.linear = {0, -1, 0};
    PlaneContact capsule{};
    check(prepareContact(body, part, volume, plane, capsule), "capsule contact");
    solveContact(body, capsule);
    check(body.linear[1] > -1, "capsule reacts");
    const auto saved = capsule;
    GroundPlane bad = plane;
    bad.normal = {0, 2, 0};
    check(!prepareContact(body, part, volume, bad, capsule), "invalid normal rejected");
    check(near(capsule.gap, saved.gap) && near(capsule.normalImpulse, saved.normalImpulse),
          "rejection preserves contact");
    Bodies bodies{};
    FittedLaunch launch{};
    for (int i = 0; i < 14; i++) {
        auto &b = bodies[i];
        b.pose.orientation = {0, 0, 0, 1};
        b.pose.center = {0, 1. + plane.skin + 3 * i, 0};
        b.inverseMass = 1;
        b.inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
        auto &p = launch.launch.parts[i];
        p.body = b.pose;
        p.radius = 1;
        p.halfHeight = 0;
        p.mass = 1;
        if (i) {
            auto &h = launch.launch.hinges[i - 1];
            h.parent = i - 1;
            h.a1 = {0, 1.5, 0};
            h.a2 = {0, -1.5, 0};
            h.f1 = h.f2 = {0, 0, 0, 1};
            h.low = -.5;
            h.high = .5;
        }
    }
    check(planeStep(bodies, launch, plane, Point{0, -9.81, 0}), "articulated plane step");
    check(bodies[13].linear[1] < 0, "gravity reaches upper body");
    check(bodies[0].linear[1] > bodies[13].linear[1], "ground reaction on lower body");
    // Projecting a chain in the air must not shift the whole assembly.
    auto flight = bodies;
    for (std::size_t i = 0; i < flight.size(); ++i) {
        auto &b = flight[i];
        b.pose.center[1] += 10;
        b.linear = {0, 0, 0};
        b.angular = {0, 0, 0};
        b.inverseMass = i == 0 ? .25 : 1;
    }
    flight[7].pose.center[0] = .01;
    auto weightedX = [](const Bodies &state) {
        double sum = 0;
        for (auto &b : state)
            sum += worldCenter(b)[0] / b.inverseMass;
        return sum;
    };
    auto beforeX = weightedX(flight);
    check(planeStep(flight, launch, plane, Point{}), "airborne projection step");
    check(near(weightedX(flight), beforeX), "anchor projection preserves horizontal COM");
    const auto snapshot = bodies;
    bad = plane;
    bad.height = std::numeric_limits<double>::quiet_NaN();
    check(!planeStep(bodies, launch, bad, Point{0, -9.81, 0}), "invalid plane rejected");
    check(bodies[0].pose.center == snapshot[0].pose.center && bodies[13].linear == snapshot[13].linear,
          "invalid step preserves bodies");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
