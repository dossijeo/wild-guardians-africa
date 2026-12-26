#pragma once
#include "terrain-contact.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <tuple>

namespace wild::physics::terrain_detail {
struct TerrainHull {
    std::array<std::uint8_t, 96> indices{};
    std::size_t count = 0;
    double radiusBound = 0;
};
// Preserve the first occurrence and the comparison semantics of Point's xyz doubles.
inline bool distinctHull(const CollisionVolume &volume, TerrainHull &out) noexcept {
    TerrainHull result{};
    if (!volume.samples) {
        out = result;
        return true;
    }
    if (volume.samples < 8)
        return false;
    // Zero means empty; otherwise the stored value is the source index plus one.
    std::array<std::uint8_t, 256> table{};
    for (std::size_t i = 0; i < volume.hull.size(); ++i) {
        const auto &p = volume.hull[i];
        const double radius = std::hypot(p[0], p[1], p[2]);
        if (!std::isfinite(radius))
            return false;
        if (radius > result.radiusBound)
            result.radiusBound = radius;
        std::uint64_t hash = UINT64_C(14695981039346656037);
        for (double value : p) {
            if (!std::isfinite(value))
                return false;
            // Equality treats -0 and +0 as equal. memcpy avoids type-punning UB.
            if (value == 0)
                value = 0;
            std::uint64_t bits;
            static_assert(sizeof(bits) == sizeof(value), "64-bit double required");
            std::memcpy(&bits, &value, sizeof(bits));
            hash ^= bits;
            hash *= UINT64_C(1099511628211);
        }
        // Mix in high bits for coordinates that share trailing zero mantissa bits.
        hash ^= hash >> 32;
        hash *= UINT64_C(0x9e3779b97f4a7c15);
        hash ^= hash >> 56;
        std::size_t slot = static_cast<std::size_t>(hash & 255);
        while (table[slot]) {
            if (volume.hull[table[slot] - 1] == p)
                break;
            slot = (slot + 1) & 255;
        }
        if (!table[slot]) {
            table[slot] = static_cast<std::uint8_t>(i + 1);
            result.indices[result.count++] = static_cast<std::uint8_t>(i);
        }
    }
    out = result;
    return true;
}
using TerrainHulls = std::array<TerrainHull, std::tuple_size_v<Bodies>>;
// Prepare transactionally; these indices are valid only for this unchanged fit.
inline bool prepareTerrainHulls(const FittedLaunch &fit, TerrainHulls &out) noexcept {
    TerrainHulls prepared{};
    for (std::size_t i = 0; i < prepared.size(); ++i)
        if (!distinctHull(fit.volumes[i], prepared[i]))
            return false;
    out = prepared;
    return true;
}
bool stepPrepared(Bodies &, const FittedLaunch &, const TerrainHulls &, TerrainView,
                  const Point &gravity) noexcept;
} // namespace wild::physics::terrain_detail

namespace wild::physics {
// The indices must have been computed for this volume and remain valid only while it is unchanged.
bool terrainSupportDistinct(TerrainView, const RigidBody &, const PartSetup &, const CollisionVolume &,
                            const terrain_detail::TerrainHull &, GroundPlane &, Point &, double &) noexcept;
} // namespace wild::physics
