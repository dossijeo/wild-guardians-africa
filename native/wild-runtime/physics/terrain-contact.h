#pragma once
#include "plane-contact.h"
#include "contact-offset.h"
#include <cstddef>

namespace wild::physics {
struct TerrainTile {
    int cx = 0, cz = 0;
    const float *heights = nullptr;
    std::size_t count = 0;
};
struct TerrainView {
    const TerrainTile *tiles = nullptr;
    std::size_t count = 0;
    // Borrowed for the duration of a physics step, like the tile heights.
    ContactList solids{};
};
bool terrainPlane(TerrainView, double x, double z, GroundPlane &) noexcept;
bool terrainSupport(TerrainView, const RigidBody &, const PartSetup &, const CollisionVolume &, GroundPlane &,
                    Point &support, double &verticalGap) noexcept;
bool terrainStep(Bodies &, const FittedLaunch &, TerrainView, const Point &gravity) noexcept;
} // namespace wild::physics
