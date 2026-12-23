#pragma once
#include "body-snapshot.h"
namespace wild::physics {
struct LaunchInput {
    Point direction{1, 0, 0}, velocity{};
    double intensity = 1, mass = 1, scale = 1, heading = 0;
};
struct LaunchImpulse {
    Point velocity{}, torque{};
};
bool prepareImpulse(const LaunchInput &, LaunchImpulse &) noexcept;
struct PartSetup {
    BodyState body;
    double radius, halfHeight, mass, angularDamping;
};
struct HingeSetup {
    int parent;
    Point a1, a2;
    Quaternion f1, f2;
    double low, high;
};
using Parts = std::array<PartSetup, 14>;
using Hinges = std::array<HingeSetup, 13>;
struct Launch {
    Parts parts;
    Hinges hinges;
    Point velocity, torque;
};
bool prepareHinges(const BodyFrame &, const Links &, const LinkSpecs &, const Parts &, double,
                   Hinges &) noexcept;
bool prepareLaunch(const BodyFrame &, const Links &, const LinkSpecs &, const LaunchInput &,
                   Launch &) noexcept;
} // namespace wild::physics
