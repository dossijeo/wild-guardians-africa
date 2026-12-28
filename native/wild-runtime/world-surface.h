#pragma once
#include <algorithm>
#include <cmath>
#include <limits>
#include <vector>
#include <type_traits>

namespace wild {
// Match the terrain index buffer, including the b--d diagonal. Preserve
// the float evaluation used for contacts and the double water/pose sampler.
template<class Heights, class Real>
inline float tileHeight(const Heights &h, Real x, Real z) {
    const int ix = std::clamp(int(x), 0, 47), iz = std::clamp(int(z), 0, 47);
    const Real u = x - ix, v = z - iz;
    const int a = iz * 49 + ix, b = a + 1, d = a + 49, c = d + 1;
    if (u + v <= 1)
        return float(h[a] + u * (h[b] - h[a]) + v * (h[d] - h[a]));
    if constexpr (std::is_same_v<Real, float>)
        return h[c] + (h[d] - h[c]) * (1 - u) + (h[b] - h[c]) * (1 - v);
    return float(h[b] * (1 - v) + h[d] * (1 - u) + h[c] * (u + v - 1));
}

// Borrow the resident height grids. Neither surface owns a second copy.
template<class Tile> struct TerrainSurface {
    const std::vector<Tile> &tiles;
    // Picking and animation require the owning sector, even on a seam.
    float heightAt(float x, float z, double cx, double cz) const {
        for (const auto &t : tiles)
            if (t.cx == cx && t.cz == cz && t.heights.size() == 49 * 49)
                return tileHeight(t.heights, double(x) - cx * 48 + 24, double(z) - cz * 48 + 24);
        return std::numeric_limits<float>::quiet_NaN();
    }
    float heightAt(float x, float z) const {
        return heightAt(x, z, std::floor((double(x) + 24) / 48), std::floor((double(z) + 24) / 48));
    }
    // Rendered effects and shadows can use the outermost resident edge.
    float height(float x, float z, float fallback) const {
        if (!std::isfinite(x) || !std::isfinite(z)) return fallback;
        for (const auto &t : tiles) {
            const float u = x - t.cx * 48 + 24, v = z - t.cz * 48 + 24;
            if (u < 0 || v < 0 || u > 48 || v > 48 || t.heights.size() != 49 * 49) continue;
            const float y = tileHeight(t.heights, u, v);
            return std::isfinite(y) ? y : fallback;
        }
        return fallback;
    }
};
template<class Tile> TerrainSurface(const std::vector<Tile> &) -> TerrainSurface<Tile>;
} // namespace wild
