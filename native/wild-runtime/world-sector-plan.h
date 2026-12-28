#pragma once
#include "world-terrain-geometry.h"
#include "world-geometry-plan.h"
#include <algorithm>
#include <cmath>
#include <iterator>
#include <utility>
#include <vector>
namespace wild::render::sector_plan {
template <class Observe>
const char *append(const WorldChunk &chunk, wild::GroundExtent &extent, unsigned biome,
                   std::vector<GroundVertex> &terrain, std::vector<GroundVertex> &water, Observe observe) {
    if (biome >= 6 || (!chunk.mask.empty() && chunk.mask.size() != Meadow::maskBytes) ||
        chunk.heights.size() != 49 * 49 || chunk.colors.size() != 49 * 49 * 3 ||
        std::abs(double(chunk.cx)) > 1000000 || std::abs(double(chunk.cz)) > 1000000)
        return "Chunk de terreno inválido";
    for (float value : chunk.heights)
        if (!std::isfinite(value)) return "Altura no finita";
    for (float value : chunk.colors)
        if (!std::isfinite(value)) return "Color de terreno no finito";
    if (terrain.size() + 49 * 49 > UINT32_MAX) return "Terreno demasiado grande";
    // The transport supplies world coordinates, shared by scattering and drawing.
    const auto &xyz = chunk.water;
    if (xyz.size() % 9 || xyz.size() > 3000000) return "Chunk de agua inválido";
    for (float v : xyz)
        if (!std::isfinite(v)) return "Agua no finita";
    extent.append(terrain, biome, chunk.cx, chunk.cz, chunk.heights.data(), chunk.colors.data(), observe);
    for (size_t i = 0; i < xyz.size(); i += 3)
        water.push_back(waterVertex(xyz[i], xyz[i + 1], xyz[i + 2]));
    return nullptr;
}

template <class Cancel>
geometry::Hierarchy build(const TerrainTopology &topology, GroundVertex *vertices, const WorldChunk &chunk,
                          Meadow &vegetation, Cancel cancelled) {
    vegetation.add(chunk, vertices);
    if (cancelled()) return {};
    return topology.build(vertices);
}
inline geometry::Hierarchy build(const TerrainTopology &topology, GroundVertex *vertices,
                                 const WorldChunk &chunk, Meadow &vegetation) {
    return build(topology, vertices, chunk, vegetation, [] { return false; });
}
inline void mergeBeds(Meadow &destination, Meadow &sector) {
    for (size_t kind = 0; kind < 3; ++kind) {
        auto &from = sector.beds[kind], &to = destination.beds[kind];
        to.insert(to.end(), std::make_move_iterator(from.begin()), std::make_move_iterator(from.end()));
    }
}
inline bool publish(geometry::Hierarchy &&hierarchy, const GroundVertex *vertices, size_t index,
                    geometry_plan::Sector &tile, std::vector<geometry::Meshlet> &meshlets,
                    std::vector<uint8_t> &indices) {
    constexpr size_t grid = TerrainTopology::grid;
    auto &directory = tile.source.directory;
    directory.pages = std::move(hierarchy.pages);
    directory.records = std::move(hierarchy.meshlets);
    directory.refinement = std::move(hierarchy.refinement);
    tile.source.vertices = grid;
    directory.validate(uint32_t(hierarchy.indices.size()), 2);
    tile.source.generated.reserve(hierarchy.indices.size());
    for (auto value : hierarchy.indices) {
        if (value >= grid) return false;
        tile.source.generated.push_back(uint16_t(value));
    }
    tile.bounds = terrainBounds(vertices);
    tile.base = directory.required(.045f);
    tile.voffset = uint32_t(index * grid * sizeof(GroundVertex));
    tile.ioffset = uint32_t(indices.size());
    auto root = tile.source.load(tile.base);
    tile.clusters = {uint32_t(meshlets.size()), uint32_t(root.records.size())};
    meshlets.insert(meshlets.end(), root.records.begin(), root.records.end());
    indices.insert(indices.end(), root.indexData(), root.indexData() + root.indexSize());
    return true;
}
} // namespace wild::render::sector_plan
