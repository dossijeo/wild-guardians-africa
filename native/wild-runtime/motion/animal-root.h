#pragma once
#include "animal-state.h"
#include "pose.h"
#include <cmath>

namespace wild::motion {
// Match the confirmed animal's parent transform, without sampling terrain.
inline bool placeAnimal(const AnimalState &animal, double surfaceY, Transform &root) noexcept {
    if (!std::isfinite(animal.x) || !std::isfinite(animal.z) || !std::isfinite(surfaceY))
        return false;
    double angle = animal.heading;
    if (animal.down && animal.downHeading.has_value()) {
        angle = *animal.downHeading;
    } else if (animal.hasPath && animal.hasWaypoint) {
        if (!std::isfinite(animal.nextX) || !std::isfinite(animal.nextZ))
            return false;
        angle = std::atan2(animal.nextX - animal.x, animal.nextZ - animal.z);
    }
    if (!std::isfinite(angle))
        return false;
    const double s = std::sin(angle * .5), c = std::cos(angle * .5);
    if (!std::isfinite(s) || !std::isfinite(c))
        return false;
    Transform result;
    result.v = {animal.x, surfaceY, animal.z, 0, s, 0, c, 1, 1, 1};
    root = result;
    return true;
}
} // namespace wild::motion
