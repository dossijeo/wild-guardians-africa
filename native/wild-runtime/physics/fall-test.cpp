#include "fall.h"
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
    FittedLaunch launch{};
    for (int i = 0; i < 14; i++) {
        auto &p = launch.launch.parts[i];
        p.body.center = {double(i), 2, -3};
        p.body.orientation = {0, 0, 0, 1};
        p.radius = .25;
        p.halfHeight = .5;
        p.mass = 2;
        p.angularDamping = .2;
        if (i) {
            auto &h = launch.launch.hinges[i - 1];
            h.parent = i - 1;
            h.f1 = h.f2 = {0, 0, 0, 1};
            h.low = -.5;
            h.high = .5;
        }
    }
    launch.launch.velocity = {1, 2, 3};
    launch.launch.torque = {0, 0, 0};
    const auto source = launch;
    Bodies first{}, second{};
    check(startFall(launch, first) && startFall(launch, second), "start independent falls");
    check(launch.launch.parts[0].body.center == source.launch.parts[0].body.center, "launch input unchanged");
    for (int i = 0; i < 14; i++) {
        check(first[i].pose.center == source.launch.parts[i].body.center && first[i].inverseMass > 0,
              "body initialized");
        for (double q : first[i].pose.orientation)
            check(std::isfinite(q), "finite rotation");
    }
    first[0].localCenter = {1, 0, 0};
    check(!near(worldCenter(first[0])[0], first[0].pose.center[0]), "geometric origin differs from COM");
    BodySnapshot snapshot{};
    check(fallSnapshot(first, snapshot), "fall snapshot");
    check(snapshot[0].center == first[0].pose.center, "snapshot uses geometric origin");
    first[0].pose.center[0] += 5;
    check(!near(first[0].pose.center[0], second[0].pose.center[0]), "body arrays independent");
    const auto saved = first;
    auto invalid = launch;
    invalid.launch.parts[9].mass = -1;
    check(!startFall(invalid, first), "negative mass rejected");
    check(first[0].pose.center == saved[0].pose.center && first[13].linear == saved[13].linear,
          "failed start transactional");
    invalid = launch;
    invalid.launch.parts[8].body.orientation = {0, 0, 0, 0};
    check(!startFall(invalid, first), "zero rotation rejected");
    check(first[0].pose.center == saved[0].pose.center, "zero rotation preserves bodies");
    auto corrupt = first;
    corrupt[10].pose.center[1] = std::numeric_limits<double>::quiet_NaN();
    const auto prior = snapshot;
    check(!fallSnapshot(corrupt, snapshot), "nonfinite snapshot rejected");
    check(snapshot[0].center == prior[0].center && snapshot[13].orientation == prior[13].orientation,
          "snapshot failure transactional");
    corrupt = first;
    corrupt[4].pose.orientation = {0, 0, 0, 0};
    check(!fallSnapshot(corrupt, snapshot), "zero snapshot rotation rejected");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
