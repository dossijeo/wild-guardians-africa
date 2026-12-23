#pragma once
#include "body-launch.h"
#include "collider-shape.h"
namespace wild::physics {
struct FittedLaunch {
    Launch launch{};
    CollisionVolumes volumes{};
};
bool prepareFittedLaunch(const BodyFrame &, const Links &, const LinkSpecs &, const LaunchInput &,
                         const CollisionVolumes &, FittedLaunch &) noexcept;
bool supportPoint(const PartSetup &, const CollisionVolume &, const Point &direction, Point &world) noexcept;
} // namespace wild::physics
