#pragma once
#include "box-support.h"
#include <cmath>
#include <iostream>
#include <limits>

namespace wild::physics {
inline int checkBoxSupport() {
    int failures = 0;
    auto check = [&](bool ok, const char *why) {
        if (!ok) {
            std::cerr << "box-support: " << why << '\n';
            ++failures;
        }
    };
    const ContactBox box{{-1., -1., -1.}, {1., 1., 1.}, true};
    RigidBody body{};
    body.pose.orientation = {0., 0., 0., 1.};
    PartSetup part{};
    part.radius = .25;
    part.halfHeight = 0.;
    CollisionVolume capsule{};
    for (int axis = 0; axis < 3; ++axis)
        for (int sign : {-1, 1}) {
            body.pose.center = {0., 0., 0.};
            body.pose.center[axis] = sign * 1.26;
            GroundPlane face{};
            Point point{};
            bool touching = false;
            const bool ok = boxSupport(body, part, capsule, box, face, point, touching);
            check(ok && touching, "capsule face contact missing");
            if (ok && touching) {
                for (int k = 0; k < 3; ++k)
                    check(std::abs(face.normal[k] - (k == axis ? double(sign) : 0.)) < 1e-8,
                          "face normal sign or axis");
                check(std::abs(face.height - 1.) < 1e-8 && std::abs(point[axis] - sign * 1.01) < 1e-8,
                      "support and face offsets");
                check(std::isfinite(point[0]) && std::isfinite(point[1]) && std::isfinite(point[2]),
                      "nonfinite contact point");
            }
        }
    GroundPlane face{};
    Point point{};
    bool touching = true;
    body.pose.center = {5., 0., 0.};
    check(boxSupport(body, part, capsule, box, face, point, touching) && !touching,
          "distant body reported contact");
    body.pose.center = {1.26, 0., 0.};
    auto inactive = box;
    inactive.active = false;
    touching = true;
    check(boxSupport(body, part, capsule, inactive, face, point, touching) && !touching,
          "inactive box reported contact");
    auto invalid = box;
    invalid.max[0] = invalid.min[0];
    check(!boxSupport(body, part, capsule, invalid, face, point, touching), "degenerate box accepted");
    invalid = box;
    invalid.max[1] = std::numeric_limits<double>::quiet_NaN();
    check(!boxSupport(body, part, capsule, invalid, face, point, touching), "nonfinite box accepted");
    invalid = box;
    invalid.min[2] = std::numeric_limits<double>::infinity();
    check(!boxSupport(body, part, capsule, invalid, face, point, touching), "infinite box accepted");
    // Rotating a tall capsule about Z turns its long axis towards the +X face.
    part.halfHeight = .5;
    body.pose.center = {1.74, 0., 0.};
    const double q = std::sqrt(.5);
    body.pose.orientation = {0., 0., q, q};
    touching = false;
    check(boxSupport(body, part, capsule, box, face, point, touching) && touching && face.normal[0] > .999,
          "rotated capsule extent ignored");
    body.pose.orientation = {0., 0., 0., 1.};
    touching = true;
    check(boxSupport(body, part, capsule, box, face, point, touching) && !touching,
          "unrotated capsule extent incorrect");
    // The asymmetric local hull extends further toward -X than +X.
    CollisionVolume hull{};
    hull.samples = 8;
    hull.radius = .4;
    for (auto &v : hull.hull)
        v = {-.4, 0., 0.};
    for (std::size_t i = 0; i < 48; ++i)
        hull.hull[i] = {.1, .1, .1};
    body.pose.center = {1.35, 0., 0.};
    body.pose.orientation = {0., 0., 0., 1.};
    touching = false;
    check(boxSupport(body, part, hull, box, face, point, touching) && touching && face.normal[0] > .999,
          "asymmetric hull support missing");
    body.pose.orientation = {0., 0., 1., 0.};
    touching = true;
    check(boxSupport(body, part, hull, box, face, point, touching) && !touching,
          "rotated asymmetric hull ignored");
    return failures;
}
} // namespace wild::physics
