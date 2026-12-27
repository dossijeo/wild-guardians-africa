#pragma once
#include "../world-sector-plan.h"
#include "../water-bed.h"
#include <cstring>

namespace wild::webgpu {
struct WetTile {
    int cx = 0, cz = 0;
    std::vector<float> heights, water;
};

// Decode the initial resident publication one sector at a time. Only heights
// survive after upload, for picking, placement and camera clearance.
struct GroundPublication {
    static constexpr unsigned grid = render::TerrainTopology::grid;
    static constexpr unsigned floatsBytes = (2 + 4 * grid) * sizeof(float);
    static constexpr unsigned tileBytes = floatsBytes + render::Meadow::maskBytes;
    static constexpr unsigned maxPairs = 4097, pairBytes = 2 * sizeof(float);
    static constexpr unsigned maxBytes = 25 * tileBytes + maxPairs * pairBytes;
    GroundExtent extent;
    std::vector<GroundVertex> vertices;
    render::ResidentGround mesh;
    float focusY = 0;

    bool read(unsigned biome, uint32_t seed, float x, float z, const uint8_t *src, size_t size,
              unsigned pairs, std::vector<WetTile> &chunks) {
        if (biome >= 6 || !std::isfinite(x) || !std::isfinite(z) || !pairs || pairs > maxPairs ||
            size <= pairs * pairBytes)
            return false;
        size -= pairs * pairBytes;
        if (size % tileBytes || size > 25 * tileBytes) return false;
        const unsigned count = size / tileBytes;
        const auto *masks = src + count * floatsBytes;
        std::vector<float> centers(pairs * 2);
        std::memcpy(centers.data(), src + size, pairs * pairBytes);
        for (float v : centers)
            if (!std::isfinite(v)) return false;
        render::Meadow meadow;
        meadow.layout(seed, biome, pairs > 1 ? centers[0] : x, pairs > 1 ? centers[1] : z, [&](auto visit) {
            for (unsigned i = 1; i < pairs; ++i)
                visit(centers[2 * i], centers[2 * i + 1]);
        });
        const render::TerrainTopology topology;
        float nearest = GroundExtent::farthest;
        vertices.reserve(count * grid);
        chunks.resize(count);
        WorldChunk chunk;
        chunk.colors.resize(3 * grid);
        chunk.mask.resize(render::Meadow::maskBytes);
        for (unsigned i = 0; i < count; ++i, src += floatsBytes, masks += chunk.mask.size()) {
            float coordinates[2];
            std::memcpy(coordinates, src, sizeof(coordinates));
            for (float v : coordinates)
                if (!std::isfinite(v) || std::abs(v) > 1000000 || v != std::trunc(v)) return false;
            chunk.cx = int(coordinates[0]);
            chunk.cz = int(coordinates[1]);
            chunk.heights.resize(grid);
            const auto *heights = src + sizeof(coordinates);
            std::memcpy(chunk.heights.data(), heights, grid * sizeof(float));
            std::memcpy(chunk.colors.data(), heights + grid * sizeof(float), 3 * grid * sizeof(float));
            std::memcpy(chunk.mask.data(), masks, chunk.mask.size());
            const size_t base = vertices.size();
            if (render::sector_plan::append(chunk, extent, biome, vertices, [&](const auto &v) {
                    const float d = (v.x - x) * (v.x - x) + (v.z - z) * (v.z - z);
                    if (d < nearest) {
                        nearest = d;
                        focusY = v.y;
                    }
                }))
                return false;
            // The resident web pack currently contains the ground atlas but no blade meshes.
            if (!mesh.append(render::sector_plan::build(topology, vertices.data() + base, chunk, meadow,
                                                        render::sector_plan::Cover::materials),
                             base))
                return false;
            chunks[i] = {chunk.cx, chunk.cz, std::move(chunk.heights), {}};
        }
        mesh.finish();
        return nearest <= 1;
    }

    static bool readWater(const uint8_t *payload, unsigned length, unsigned biome, const float *bounds,
                          std::vector<WetTile> &chunks, BedPixels &bed, std::vector<GroundVertex> &vertices) {
        constexpr unsigned samples = 97 * 97;
        const auto count = chunks.size();
        float triangle[9];
        for (unsigned at = 0; at < length;) {
            if (length - at < 2 + samples) return false;
            float head[2];
            std::memcpy(head, payload + at * sizeof(float), sizeof(head));
            at += 2;
            for (float n : head)
                if (!std::isfinite(n) || n < 0 || n > length || n != std::trunc(n)) return false;
            const unsigned id = unsigned(head[0]), n = unsigned(head[1]);
            if (id >= count || !n || n % 9 || n > length - at - samples || !chunks[id].water.empty() ||
                n / 3 + vertices.size() > 1000000)
                return false;
            auto &chunk = chunks[id];
            for (unsigned j = 0; j < n; j += 9) {
                std::memcpy(triangle, payload + (at + j) * sizeof(float), sizeof(triangle));
                if (render::sector_plan::appendWater(triangle, 9, vertices, chunk.cx * 48, chunk.cz * 48))
                    return false;
            }
            chunk.water.resize(samples);
            std::memcpy(chunk.water.data(), payload + (at + n) * sizeof(float), samples * sizeof(float));
            at += n + samples;
        }
        auto sample = [&](const WetTile &tile, unsigned i, unsigned j, float &h, float &s) {
            s = tile.water[j * 97 + i];
            if (biome == 2)
                wild::wetlandBed(s, h, s);
            else
                h = wild::tileHeight(tile.heights, i * .5, j * .5);
        };

        if (!wild::prepareBed(bed, chunks, int(bounds[0] + 24) / 48, int(bounds[1] + 24) / 48,
                              unsigned(bounds[2] - bounds[0]) / 48, unsigned(bounds[3] - bounds[1]) / 48,
                              sample))
            return false;
        for (auto &t : chunks)
            std::vector<float>().swap(t.water);
        return true;
    }
};
} // namespace wild::webgpu
