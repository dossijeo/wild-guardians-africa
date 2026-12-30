#pragma once
#include "../world-sector-plan.h"
#include "../water-bed.h"
#include <cstring>

namespace wild::webgpu {
struct WetTile {
    int cx = 0, cz = 0;
    std::vector<float> heights, water;
};

// Decode one sector at a time. Retain heights for picking and placement,
// and meadow cells for per-view instance gathering.
struct GroundPublication {
    static constexpr unsigned grid = render::TerrainTopology::grid;
    static constexpr unsigned floatsBytes = (2 + 4 * grid) * sizeof(float);
    static constexpr unsigned tileBytes = floatsBytes + render::Meadow::maskBytes;
    static constexpr unsigned maxPairs = 4097, pairBytes = 2 * sizeof(float);
    static constexpr unsigned maxBytes = 25 * tileBytes + maxPairs * pairBytes;
    GroundExtent extent;
    std::vector<GroundVertex> vertices;
    render::ResidentGround mesh;
    render::Meadow meadow;
    std::vector<GroundVertex> water;
    BedPixels bed;
    float focusY = 0, nearest = GroundExtent::farthest;
    struct TriangleRange { unsigned first, count; };
    std::array<TriangleRange, 25> ranges{};

    bool read(unsigned biome, uint32_t seed, float x, float z, const uint8_t *src, size_t size,
              unsigned pairs, std::vector<WetTile> &chunks, const uint8_t *payload, unsigned length,
              unsigned step = 25) {
        if (biome >= 6 || !std::isfinite(x) || !std::isfinite(z) || !pairs || pairs > maxPairs ||
            size <= pairs * pairBytes)
            return false;
        size -= pairs * pairBytes;
        if (size % tileBytes || size > 25 * tileBytes) return false;
        const unsigned count = size / tileBytes;
        const auto *masks = src + count * floatsBytes;
        // Normal startup decodes all tiles in one call. Exploration yields
        // after each tile, keeping the previous complete scene on screen.
        if (step!=25 && (step>=count || mesh.sectors.size()!=step)) return false;
        if (!step || step==25) {
            std::vector<float> centers(pairs * 2);
            std::memcpy(centers.data(), src + size, pairs * pairBytes);
            for (float v : centers)
                if (!std::isfinite(v)) return false;
            meadow.layout(seed, biome, pairs > 1 ? centers[0] : x, pairs > 1 ? centers[1] : z, [&](auto visit) {
                for (unsigned i = 1; i < pairs; ++i)
                    visit(centers[2 * i], centers[2 * i + 1]);
            });
            vertices.reserve(count * grid);
            chunks.resize(count);
            constexpr unsigned samples = 97 * 97;
            size_t total = 0;
            for (unsigned at = 0; at < length;) {
                if (length - at < 2 + samples) return false;
                float head[2];
                std::memcpy(head, payload + at * sizeof(float), sizeof(head));
                at += 2;
                for (float n : head)
                    if (!std::isfinite(n) || n < 0 || n > length || n != std::trunc(n)) return false;
                const unsigned id = unsigned(head[0]), n = unsigned(head[1]);
                if (id >= count || !n || n % 9 || n > length - at - samples || !chunks[id].water.empty() ||
                    n / 3 + total > 1000000)
                    return false;
                auto &chunk = chunks[id];
                ranges[id] = {at, n};
                total += n / 3;
                chunk.water.resize(samples);
                std::memcpy(chunk.water.data(), payload + (at + n) * sizeof(float), samples * sizeof(float));
                at += n + samples;
            }
            water.reserve(total);
        }

        static const render::TerrainTopology topology;
        const unsigned begin=step==25 ? 0 : step, end=step==25 ? count : step+1;
        src+=begin*floatsBytes;
        masks+=begin*render::Meadow::maskBytes;
        WorldChunk chunk;
        chunk.colors.resize(3 * grid);
        chunk.mask.resize(render::Meadow::maskBytes);
        for (unsigned i = begin; i < end; ++i, src += floatsBytes, masks += chunk.mask.size()) {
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
            // The shared shoreline exclusion uses world coordinates before scattering.
            const auto range = ranges[i];
            chunk.water.resize(range.count);
            if (range.count) {
                std::memcpy(chunk.water.data(), payload + range.first * sizeof(float), range.count * sizeof(float));
                for (unsigned j = 0; j < range.count; j += 3) {
                    chunk.water[j] += chunk.cx * 48;
                    chunk.water[j + 2] += chunk.cz * 48;
                }
            }
            const size_t base = vertices.size();
            if (render::sector_plan::append(chunk, extent, biome, vertices, water, [&](const auto &v) {
                    const float d = (v.x - x) * (v.x - x) + (v.z - z) * (v.z - z);
                    if (d < nearest) {
                        nearest = d;
                        focusY = v.y;
                    }
                }))
                return false;
            if (!mesh.append(render::sector_plan::build(topology, vertices.data() + base, chunk, meadow),
                             base, vertices.data() + base))
                return false;
            chunks[i].cx = chunk.cx;
            chunks[i].cz = chunk.cz;
            chunks[i].heights = std::move(chunk.heights);
        }
        if (end<count) return true;
        mesh.finish();
        if (nearest > 1) return false;
        if (!length) return true;
        const auto *bounds = extent.bounds;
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
