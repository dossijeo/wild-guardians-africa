#pragma once
#include "terrain-contact.h"
#include "box-support.h"
#include <array>
#include <cmath>
#include <cstdio>

namespace wild::physics {
inline int checkBoxStep() {
    int failures = 0;
    auto check = [&](bool ok, const char *label) {
        if (!ok) {
            std::fprintf(stderr, "FAIL box %s\n", label);
            ++failures;
        }
    };
    std::array<float, 49 * 49> heights{};
    TerrainTile tile{0, 0, heights.data(), heights.size()};
    TerrainView plain{&tile, 1};
    Bodies initial{};
    FittedLaunch fit{};
    for (std::size_t i = 0; i < initial.size(); ++i) {
        auto &body = initial[i];
        body.pose.orientation = {0, 0, 0, 1};
        body.pose.center = {0, 1.05 + 3 * double(i), 0};
        body.linear = {2, 0, 0};
        body.inverseMass = 1;
        body.inverseInertia = {1, 0, 0, 0, 1, 0, 0, 0, 1};
        auto &part = fit.launch.parts[i];
        part.body = body.pose;
        part.radius = 1;
        part.halfHeight = 0;
        part.mass = 1;
        if (i) {
            auto &h = fit.launch.hinges[i - 1];
            h.parent = static_cast<int>(i - 1);
            h.a1 = {0, 1.5, 0};
            h.a2 = {0, -1.5, 0};
            h.f1 = h.f2 = {0, 0, 0, 1};
            h.low = -.5;
            h.high = .5;
        }
    }
    const ContactBox wall{{1.02, -1, -3}, {1.3, 50, 3}, true};
    auto same = [](const Bodies &a, const Bodies &b) {
        for (std::size_t i = 0; i < a.size(); ++i)
            if (a[i].pose.center != b[i].pose.center || a[i].pose.orientation != b[i].pose.orientation ||
                a[i].localCenter != b[i].localCenter || a[i].linear != b[i].linear ||
                a[i].angular != b[i].angular || a[i].inverseInertia != b[i].inverseInertia ||
                a[i].inverseMass != b[i].inverseMass || a[i].angularDamping != b[i].angularDamping)
                return false;
        return true;
    };
    GroundPlane face{};
    Point point{};
    bool touching = false;
    check(boxSupport(initial[0], fit.launch.parts[0], fit.volumes[0], wall, face, point, touching) &&
              touching && face.normal[0] < 0,
          "wall support");
    auto free = initial, blocked = initial, inactive = initial;
    TerrainView active = plain;
    active.solids = {&wall, 1};
    ContactBox disabled = wall;
    disabled.active = false;
    TerrainView disabledView = plain;
    disabledView.solids = {&disabled, 1};
    const bool freeOk = terrainStep(free, fit, plain, {0, -9.81, 0});
    const bool blockedOk = terrainStep(blocked, fit, active, {0, -9.81, 0});
    const bool inactiveOk = terrainStep(inactive, fit, disabledView, {0, -9.81, 0});
    check(freeOk && blockedOk && inactiveOk, "valid terrain steps");
    if (freeOk && inactiveOk)
        check(same(free, inactive), "inactive exact reference");
    if (freeOk && blockedOk)
        check(blocked[0].linear[0] < free[0].linear[0], "lateral wall reaction");
    auto unchanged = initial;
    TerrainView bad = plain;
    bad.solids = {nullptr, 1};
    check(!terrainStep(unchanged, fit, bad, {0, -9.81, 0}) && same(unchanged, initial),
          "broken list transaction");
    ContactBox degenerate = wall;
    degenerate.max[0] = degenerate.min[0];
    bad = plain;
    bad.solids = {&degenerate, 1};
    unchanged = initial;
    check(!terrainStep(unchanged, fit, bad, {0, -9.81, 0}) && same(unchanged, initial),
          "degenerate transaction");
    std::array<ContactBox, 4> crowded{wall, wall, wall, wall};
    bad = plain;
    bad.solids = {crowded.data(), crowded.size()};
    unchanged = initial;
    check(!terrainStep(unchanged, fit, bad, {0, -9.81, 0}) && same(unchanged, initial),
          "contact overflow transaction");
    return failures;
}
} // namespace wild::physics
