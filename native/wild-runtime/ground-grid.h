#pragma once
#include "world-sun.h"
#include <limits>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>
namespace wild {
struct GroundVertex {
    float x, y, z, nx, ny, nz, u, v, r, g, b, wear = 0, cover = 0;
};
static_assert(sizeof(GroundVertex) == 52);
inline GroundVertex groundVertex(int cx, int cz, int x, int z, const float *heights, const float *colors) {
    const int i = z * 49 + x;
    const float dx = heights[z * 49 + std::max(0, x - 1)] - heights[z * 49 + std::min(48, x + 1)];
    const float dz = heights[std::max(0, z - 1) * 49 + x] - heights[std::min(48, z + 1) * 49 + x];
    const float l = std::sqrt(dx * dx + 4 + dz * dz);
    const float wx = float(cx) * 48 + x - 24, wz = float(cz) * 48 + z - 24;
    return {wx,
            heights[i],
            wz,
            dx / l,
            2 / l,
            dz / l,
            wx / 12,
            wz / 12,
            colors[i * 3],
            colors[i * 3 + 1],
            colors[i * 3 + 2]};
}
inline void groundUV(GroundVertex &vertex, unsigned biome) {
    static constexpr float tiling[] = {.155f, .155f, .115f, .12f, .2f, .1f};
    vertex.u = (.8f * vertex.x + .6f * vertex.z) * tiling[biome];
    vertex.v = (-.6f * vertex.x + .8f * vertex.z) * tiling[biome];
}
inline GroundVertex waterVertex(float x, float y, float z) {
    return {x, y, z, 0, 1, 0, x / 12, z / 12, 1, 1, 1};
}

// The source owns the input grids. Each backend can choose its index storage
// without changing normals, UVs, world bounds or the sun projection.
struct GroundExtent {
    static constexpr float farthest = std::numeric_limits<float>::max();
    float bounds[4]{farthest, farthest, -farthest, -farthest};
    float minY = farthest, maxY = -farthest;

    template<class Observe>
    void append(std::vector<GroundVertex> &vertices, unsigned biome, int cx, int cz,
                const float *heights, const float *colors, Observe observe) {
        for (int row = 0; row < 49; ++row)
            for (int col = 0; col < 49; ++col) {
                auto v = groundVertex(cx, cz, col, row, heights, colors);
                groundUV(v, biome);
                minY = std::min(minY, v.y);
                maxY = std::max(maxY, v.y);
                observe(v);
                vertices.push_back(v);
            }
        bounds[0] = std::min(bounds[0], float(cx * 48 - 24));
        bounds[1] = std::min(bounds[1], float(cz * 48 - 24));
        bounds[2] = std::max(bounds[2], float(cx * 48 + 24));
        bounds[3] = std::max(bounds[3], float(cz * 48 + 24));
    }
    sun::Matrix sunProjection() const { return sun::sunMatrix(bounds, minY - 15, maxY + 100); }
};
inline void groundIndices(std::vector<uint32_t> &topology, uint32_t base) {
    for (uint32_t z = 0; z < 48; ++z)
        for (uint32_t x = 0; x < 48; ++x) {
            const uint32_t a = base + z * 49 + x, b = a + 1, d = a + 49, c = d + 1;
            topology.insert(topology.end(), {a, d, b, b, d, c});
        }
}
} // namespace wild
