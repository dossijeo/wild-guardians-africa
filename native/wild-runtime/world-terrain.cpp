#include "water-bed.h"
#include "world-frame.h"
#include "camera-terrain.h"
#include "world-terrain-state.h"
#include "../../src/world/wild-engine/spatial-site.h"
#include <json.hpp>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>
#include <stdexcept>
#include <string>

// These are the C ABI of the same generator used by spatial-world.js.  The
// generator's buffers and world are process-global, so copy every selected
// chunk while holding one lock and never retain its pointers in WorldFrame.
extern "C" {
float *spatial_heights_ptr();
float *spatial_colors_ptr();
unsigned char *spatial_ground_mask_ptr();
float *spatial_water_triangles_ptr();
int spatial_water_vertex_count();
float spatial_water_shore_anywhere(float, float);
float spatial_fluid_level_anywhere(float, float);
void *spatial_props_ptr();
int spatial_prop_count();
}
namespace {
using Json = nlohmann::json;
using NativeProp = wild::terrain::NativeProp;
constexpr int side = wild::terrain::World::side, grid = side+1;
void require(bool ok, const char *why) {
    if (!ok)
        throw std::runtime_error(why);
}
template <class T> void copyBuffer(std::vector<T> &out, const T *ptr, size_t count, const char *why) {
    require(count == 0 || ptr != nullptr, why);
    if (count)
        out.assign(ptr, ptr + count);
}
} // namespace

WorldChunk readTerrainChunk(int cx, int cz) {
    WorldChunk out;
    out.cx = cx;
    out.cz = cz;
    copyBuffer(out.heights, spatial_heights_ptr(), grid * grid, "Missing height grid");
    copyBuffer(out.colors, spatial_colors_ptr(), grid * grid * 3, "Missing color grid");
    copyBuffer(out.mask, spatial_ground_mask_ptr(), 35 * 35 * 4, "Missing ground mask");
    const int count = spatial_water_vertex_count();
    require(count >= 0 && count % 3 == 0, "Invalid water triangle buffer");
    copyBuffer(out.water, spatial_water_triangles_ptr(), size_t(count) * 3, "Missing water vertices");
    const int total = spatial_prop_count();
    require(total >= 0 && total <= 1000000, "Invalid prop count");
    const auto *src = static_cast<const unsigned char *>(spatial_props_ptr());
    require(total == 0 || src, "Missing prop buffer");
    out.props.reserve(size_t(total));
    for (int i = 0; i < total; i++) {
        NativeProp p;
        std::memcpy(&p, src + size_t(i) * sizeof(p), sizeof(p));
        require(p.slot >= 0 && p.slot < 20, "Invalid native prop slot");
        out.props.push_back({p.x, p.y, p.z, p.scale, p.yaw, p.radius, p.slot});
    }
    return out;
}

WorldChunk sampleTerrainChunk(int cx, int cz) {
    WorldChunk chunk;
    chunk.cx = cx;
    chunk.cz = cz;
    wild::spatial::visitVisualChunk(cx, cz, &chunk, [](void *p) {
        auto &out = *static_cast<WorldChunk *>(p);
        out = readTerrainChunk(out.cx, out.cz);
    });
    return chunk;
}

float WorldFrame::heightAt(float px, float pz) const {
    if (!std::isfinite(px) || !std::isfinite(pz))
        return std::numeric_limits<float>::quiet_NaN();
    const int cx = wild::terrain::World::coordinate(px), cz = wild::terrain::World::coordinate(pz);
    return wild::TerrainSurface{chunks}.heightAt(px, pz, cx, cz);
}

// One continuous field for the resident square. Long water triangles span
// banks and deep channels, so their corner heights cannot describe the bed.
// The RG height and B shore encoding follows webgpu-water-bed.js.
static void prepareWaterBed(WorldFrame &frame, int cx, int cz, int radius) {
    wild::BedPixels result;
    constexpr unsigned samples = 2 * side + 1;
    std::vector<float> shoreTile(samples * samples);
    auto sample = [&](const WorldChunk &chunk, unsigned i, unsigned j, float &height, float &shore) {
        if (!i && !j) wild::spatial::sampleBedTile(chunk.cx, chunk.cz, shoreTile.data());
        shore = shoreTile[j * samples + i];
        if (frame.biome == 2)
            wild::wetlandBed(shore, height, shore);
        else
            height = wild::tileHeight(chunk.heights, i * .5, j * .5);
    };
    const unsigned span = 2 * radius + 1;
    require(wild::prepareBed(result, frame.chunks, cx - radius, cz - radius, span, span, sample) &&
            result.width == result.height, "Missing water bed");
    frame.bed = {int(result.width), result.low, result.span, std::move(result.pixels)};
}

static void finishTerrain(WorldFrame &frame, int cx, int cz, int radius);
static WorldFrame readFrame(const wild::terrain::World &map, const Json &village, bool live);
WorldFrame captureExpansion(const wild::terrain::Expansion &change) {
    return readFrame(change.map, change.villages.front(), true);
}

WorldFrame generateWorld(const Campaign &game) {
    const Json state = Json::parse(game.snapshot);
    require(state.at("seed") == game.seed, "Campaign seed differs from snapshot");
    wild::terrain::World map(wild::terrain::World::Use::Frame);
    map.open(state);
    require(map.biome == game.biome, "Campaign biome differs from snapshot");
    auto frame = readFrame(map, state.at("villages").front(), false);
    frame.culture = game.culture;
    return frame;
}

static WorldFrame readFrame(const wild::terrain::World &map, const Json &village, bool live) {
    const int cx = map.cx, cz = map.cz;
    WorldFrame frame;
    frame.seed = map.seed;
    frame.villageX=village.at("x").get<float>();
    frame.villageZ=village.at("z").get<float>();
    frame.biome = map.biome;
    frame.x = float(map.x);
    frame.z = float(map.z);
    constexpr int radius = wild::terrain::World::radius;
    frame.chunks.reserve((2 * radius + 1) * (2 * radius + 1));
    for (int dz = -radius; dz <= radius; dz++)
        for (int dx = -radius; dx <= radius; dx++) {
            const int ax = cx + dx, az = cz + dz;
            if (!live) map.select(ax,az);
            frame.chunks.push_back(live ? sampleTerrainChunk(ax, az) : readTerrainChunk(ax, az));
        }
    finishTerrain(frame, cx, cz, radius);
    frame.y = frame.heightAt(frame.x, frame.z);
    require(std::isfinite(frame.y), "Missing focus height");
    return frame;
}

static void finishTerrain(WorldFrame &frame, int cx, int cz, int radius) {
    prepareWaterBed(frame, cx, cz, radius);
    if (frame.biome == 1 || frame.biome == 2 || frame.biome == 4) {
        // Only this reader holds the generator lock. Never query the global
        // spatial engine from presentation or depend on the GPU water texture.
        auto &grid = frame.shore;
        grid.side = (2 * radius + 1) * side / 4;
        grid.left = float(cx * side - grid.side * 2);
        grid.top = float(cz * side - grid.side * 2);
        grid.distances.reserve(size_t(grid.side) * grid.side);
        for (int j = 0; j < grid.side; ++j) for (int i = 0; i < grid.side; ++i) {
            const float px = grid.left + 4 * i + 2, pz = grid.top + 4 * j + 2;
            const float level = spatial_fluid_level_anywhere(px, pz);
            const float shore = level == 0 ? spatial_water_shore_anywhere(px, pz) : 0;
            grid.distances.push_back(std::isfinite(level) && std::isfinite(shore) ? shore : -1.f);
        }
    }
}

bool wild::terrain::CameraTerrain::step() {
    require(window.valid() && cursor <= 25, "Invalid visual window");
    if (cursor < 25) {
        const int x = window.x + int(cursor%5)-2, z = window.z + int(cursor/5)-2;
        const auto &source = previous ? previous->frame.chunks : initial;
        const auto found = std::find_if(source.begin(),source.end(),
            [&](const WorldChunk &c) { return x==c.cx && z==c.cz; });
        if (found != source.end()) frame.chunks.push_back(*found);
        else frame.chunks.push_back(sampleTerrainChunk(x,z));
        ++cursor;
        return false;
    }
    previous.reset();
    initial.clear();
    finishTerrain(frame,window.x,window.z,2);
    frame.y = frame.heightAt(window.centerX(),window.centerZ());
    require(std::isfinite(frame.y), "Missing camera terrain");
    return true;
}
