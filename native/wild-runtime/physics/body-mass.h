#pragma once
#include "fitted-launch.h"
namespace wild::physics {
struct Face {
    std::size_t a, b, c;
};
struct HullMesh {
    std::array<Face, 188> faces{};
    std::size_t count = 0;
};
struct BodyMass {
    double mass = 0;
    Point center{};
    std::array<double, 9> inertia{};
};
bool buildHull(const CollisionVolume &, HullMesh &) noexcept;
bool bodyMass(const PartSetup &, const CollisionVolume &, BodyMass &) noexcept;
} // namespace wild::physics
