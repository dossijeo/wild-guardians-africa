#pragma once
#include "ragdoll.h"
#include <array>
#include <cstddef>
namespace wild::physics {
struct CollisionVolume {
    Point offset{};
    double radius = 0, halfHeight = 0;
    std::array<Point, 96> hull{};
    std::size_t samples = 0;
};
using CollisionVolumes = std::array<CollisionVolume, 14>;
using Hull = std::array<std::size_t, 96>;
// Hull entries index the input point array. Fewer than eight points use the default capsule.
struct ColliderShape {
    Point offset{};
    double radius = 0, halfHeight = 0;
    Hull hull{};
    std::size_t samples = 0;
};
bool selectHull(const Point *, std::size_t, Hull &) noexcept;
bool fitCollider(const Point *, std::size_t, double *scratch, std::size_t capacity, ColliderShape &) noexcept;
} // namespace wild::physics
