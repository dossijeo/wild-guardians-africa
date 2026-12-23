#pragma once
#include "terrain-contact.h"
#include <cmath>
#include <limits>

namespace wild::physics::terrain_detail {
// Cache only within a support query. The height storage belongs to the terrain owner.
class Sampler {
    TerrainView view;
    const float *heights = nullptr;
    double left = 0, top = 0;

    bool locate(double x, double z) noexcept {
        if (!view.tiles || !view.count)
            return false;
        const double tx = std::floor(x / 48 + .5), tz = std::floor(z / 48 + .5);
        constexpr auto minTile = std::numeric_limits<int>::min(), maxTile = std::numeric_limits<int>::max();
        if (!(tx >= minTile && tx <= maxTile && tz >= minTile && tz <= maxTile))
            return false;
        const int cx = static_cast<int>(tx), cz = static_cast<int>(tz);
        for (std::size_t i = 0; i < view.count; ++i) {
            const auto &tile = view.tiles[i];
            if (tile.cx != cx || tile.cz != cz)
                continue;
            if (!tile.heights || tile.count != 49 * 49)
                return false;
            heights = tile.heights;
            left = tx * 48 - 24;
            top = tz * 48 - 24;
            return true;
        }
        return false;
    }

  public:
    explicit Sampler(TerrainView terrain) noexcept : view(terrain) {}
    // Heights are float samples. Differences and interpolation are in double.
    bool sample(double x, double z, double &y, double &dx, double &dz) noexcept {
        if (!heights || !(x >= left && x < left + 48 && z >= top && z < top + 48))
            if (!locate(x, z))
                return false;
        const double lx = x - left, lz = z - top;
        if (!(lx >= 0 && lx <= 48 && lz >= 0 && lz <= 48))
            return false;
        const int ix = lx == 48 ? 47 : static_cast<int>(lx), iz = lz == 48 ? 47 : static_cast<int>(lz);
        const double u = lx - ix, v = lz - iz;
        const float *cell = heights + iz * 49 + ix;
        const double b = cell[1], d = cell[49];
        // Same b--d diagonal as the native terrain and WorldFrame::heightAt.
        if (u + v <= 1) {
            const double a = cell[0];
            dx = b - a;
            dz = d - a;
            y = a + dx * u + dz * v;
        } else {
            const double c = cell[50];
            dx = c - d;
            dz = c - b;
            y = c + dx * (u - 1) + dz * (v - 1);
        }
        return std::isfinite(y);
    }
};
} // namespace wild::physics::terrain_detail
