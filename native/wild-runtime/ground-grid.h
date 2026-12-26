#pragma once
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
inline void groundIndices(std::vector<uint32_t> &topology, uint32_t base) {
    for (uint32_t z = 0; z < 48; ++z)
        for (uint32_t x = 0; x < 48; ++x) {
            const uint32_t a = base + z * 49 + x, b = a + 1, d = a + 49, c = d + 1;
            topology.insert(topology.end(), {a, d, b, b, d, c});
        }
}
} // namespace wild
