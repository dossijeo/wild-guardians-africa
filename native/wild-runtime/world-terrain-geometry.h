#pragma once
#include "ground-grid.h"
#include "world-scene.h"
#include "geometry/view.h"
#include <array>

namespace wild::render {
inline constexpr uint64_t selectionBudget = 128ull << 20;
inline geometry::View selectionView(const float *vp, float x, float y, float z, unsigned height) {
    return geometry::View::perspective(vp, x, y, z, .5f * height / std::tan(worldHalfFov), .5f);
}

// Build once per load and share read-only topology across the sector jobs.
class TerrainTopology {
  public:
    static constexpr size_t grid = 49 * 49;
    TerrainTopology() {
        topology.reserve(48 * 48 * 6);
        groundIndices(topology, 0);
        // Keep boundaries locked so independently selected neighbours meet.
        for (unsigned z = 0; z <= 48; ++z)
            for (unsigned x = 0; x <= 48; ++x)
                locks[z * 49 + x] = x == 0 || z == 0 || x == 48 || z == 48;
    }
    geometry::Hierarchy build(const GroundVertex *vertices) const {
        constexpr float weights[] = {.15f, .15f, .15f, .01f, .01f, .5f, .5f, .5f, .5f, .5f};
        return geometry::build({vertices, grid, sizeof(GroundVertex), topology.data(), topology.size(),
                                weights, 10, 0, locks.data()});
    }

  private:
    std::array<uint8_t, grid> locks{};
    std::vector<uint32_t> topology;
};

inline geometry::Sphere terrainBounds(const GroundVertex *vertices) {
    constexpr size_t grid = TerrainTopology::grid;
    const auto &center = vertices[grid / 2];
    float radius = 0;
    for (size_t j = 0; j < grid; ++j) {
        const auto &v = vertices[j];
        const float x = v.x - center.x, y = v.y - center.y, z = v.z - center.z;
        radius = std::max(radius, x * x + y * y + z * z);
    }
    return {center.x, center.y, center.z, std::sqrt(radius) + .01f};
}

// Keep sector order for both streamed pages and contiguous resident spans.
// Fine selection still belongs to selectCS.
template<class Sectors, class Emit>
void terrainRuns(const geometry::View &view, const Sectors &sectors, Emit emit) {
    if (sectors.empty()) return;
    size_t first = 0;
    bool visible = view.intersects(sectors[0].bounds);
    for (size_t i = 1; i < sectors.size(); ++i) {
        const bool next = view.intersects(sectors[i].bounds);
        if (next != visible) {
            emit(visible, first, i);
            first = i;
            visible = next;
        }
    }
    emit(visible, first, sectors.size());
}

// Fully resident sectors share one binding. Retain the cluster spans so a
// camera change only affects selection, never the geometry or render bundle.
struct ResidentGround {
    struct Sector {
        geometry::Sphere bounds;
        geometry::Range clusters;
    };
    // Adjacent resident sectors share a binding. Pack visible runs into the
    // front of the command buffer without moving any index or cluster data.
    template<class Emit>
    static uint32_t select(const geometry::View &view, const std::vector<Sector> &sectors, Emit emit) {
        uint32_t draws = 0;
        terrainRuns(view, sectors, [&](bool visible, size_t first, size_t end) {
            if (!visible) return;
            const auto begin = sectors[first].clusters.first;
            const auto &last = sectors[end - 1].clusters;
            const uint32_t count = last.first + last.count - begin;
            emit(geometry::Range{begin, count}, geometry::Range{draws, count});
            draws += count;
        });
        return draws;
    }

    std::vector<Sector> sectors;
    std::vector<uint16_t> indices;
    std::vector<geometry::Meshlet> meshlets;

    bool append(const geometry::Hierarchy &part, size_t base, const GroundVertex *vertices) {
        constexpr size_t grid = TerrainTopology::grid;
        if (!vertices || base > 65536 - grid || base != sectors.size() * grid || part.meshlets.empty() ||
            part.meshlets.size() > UINT32_MAX - meshlets.size()) return false;
        for (auto index : part.indices)
            if (index >= grid) return false;
        sectors.push_back({terrainBounds(vertices), {uint32_t(meshlets.size()), uint32_t(part.meshlets.size())}});
        for (auto cluster : part.meshlets) {
            cluster.firstIndex += uint32_t(indices.size());
            meshlets.push_back(cluster);
        }
        for (auto index : part.indices) indices.push_back(uint16_t(base + index));
        return true;
    }
    void finish() {
        if (indices.size() % 2) indices.push_back(0); // queue write alignment
    }
};
} // namespace wild::render
