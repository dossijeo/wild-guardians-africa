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

// Fully resident sectors can share one binding and one dispatch. Rebase the
// local addresses once, leaving the cut and frustum decisions to selectCS.
struct ResidentGround {
    std::vector<uint16_t> indices;
    std::vector<geometry::Meshlet> meshlets;

    bool build(const std::vector<GroundVertex> &vertices) {
        constexpr size_t grid = TerrainTopology::grid;
        if (vertices.empty() || vertices.size() % grid || vertices.size() > 65536)
            return false;
        const TerrainTopology topology;
        indices.clear();
        meshlets.clear();
        for (size_t base = 0; base < vertices.size(); base += grid) {
            const auto part = topology.build(vertices.data() + base);
            for (auto cluster : part.meshlets) {
                cluster.firstIndex += uint32_t(indices.size());
                meshlets.push_back(cluster);
            }
            for (auto index : part.indices) {
                if (index >= grid) return false;
                indices.push_back(uint16_t(base + index));
            }
        }
        if (indices.size() % 2) indices.push_back(0); // queue write alignment
        return !meshlets.empty();
    }
};
} // namespace wild::render
