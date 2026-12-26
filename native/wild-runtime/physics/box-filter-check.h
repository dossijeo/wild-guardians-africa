#pragma once
#include "box-filter.h"
#include "box-support.h"
#include <array>
#include <cmath>
#include <iostream>
#include <limits>

namespace wild::physics {
inline int checkBoxFilter() {
    int failures = 0;
    auto check = [&](bool ok, const char *why) {
        if (!ok) {
            std::cerr << "box-filter: " << why << '\n';
            ++failures;
        }
    };
    RigidBody body{};
    body.pose.orientation = {0., 0., 0., 1.};
    PartSetup part{};
    part.radius = .25;
    part.halfHeight = .5;
    CollisionVolume capsule{};
    CollisionVolume hull{};
    hull.samples = 8;
    hull.radius = .4;
    for (auto &point : hull.hull)
        point = {-.4, 0., 0.};
    for (std::size_t i = 0; i < 48; ++i)
        hull.hull[i] = {.1, .1, .1};
    terrain_detail::TerrainHull capsuleHull{}, preparedHull{};
    check(terrain_detail::distinctHull(capsule, capsuleHull) && capsuleHull.radiusBound == 0.,
          "capsule radius bound");
    check(terrain_detail::distinctHull(hull, preparedHull) && preparedHull.radiusBound >= .4,
          "asymmetric hull radius bound");
    const std::array<ContactBox, 3> boxes{{{{-1., -1., -1.}, {1., 1., 1.}, true},
                                           {{4., -.5, -.5}, {5., .5, .5}, true},
                                           {{-5., -1., -1.}, {-4., 1., 1.}, true}}};
    const std::array<Point, 5> locations{
        {{1.26, 0., 0.}, {-1.26, 0., 0.}, {4.75, .2, 0.}, {-4.2, 0., .1}, {100., 0., 0.}}};
    const double h = std::sqrt(.5);
    const std::array<Quaternion, 3> orientations{{{0., 0., 0., 1.}, {0., 0., h, h}, {0., 0., 1., 0.}}};
    for (const auto *volume : {&capsule, &hull}) {
        const auto &prepared = volume == &capsule ? capsuleHull : preparedHull;
        for (const auto &location : locations)
            for (const auto &orientation : orientations) {
                body.pose.center = location;
                body.pose.orientation = orientation;
                for (const auto &box : boxes) {
                    GroundPlane face{};
                    Point point{};
                    bool exact = false, candidate = false;
                    const bool valid = boxSupport(body, part, *volume, box, face, point, exact);
                    const bool filtered =
                        box_detail::mayTouch(body, part, *volume, prepared, {&box, 1}, candidate);
                    check(valid && filtered && (!exact || candidate), "exact contact discarded");
                }
            }
    }
    body.pose.center = {100., 0., 0.};
    body.pose.orientation = {0., 0., 0., 1.};
    bool candidate = true;
    check(box_detail::mayTouch(body, part, capsule, capsuleHull, {boxes.data(), boxes.size()}, candidate) &&
              !candidate,
          "distant boxes not culled");
    auto inactive = boxes[0];
    inactive.active = false;
    body.pose.center = {1.26, 0., 0.};
    candidate = true;
    check(box_detail::mayTouch(body, part, capsule, capsuleHull, {&inactive, 1}, candidate) && !candidate,
          "inactive box not culled");
    candidate = true;
    check(!box_detail::mayTouch(body, part, capsule, capsuleHull, {nullptr, 1}, candidate) && candidate,
          "null list accepted or output changed");
    std::array<ContactBox, 2> invalid{boxes[0], boxes[1]};
    invalid[1].max[0] = std::numeric_limits<double>::quiet_NaN();
    candidate = false;
    check(!box_detail::mayTouch(body, part, capsule, capsuleHull, {invalid.data(), invalid.size()},
                                candidate) &&
              !candidate,
          "late invalid box accepted or output changed");
    return failures;
}
} // namespace wild::physics
