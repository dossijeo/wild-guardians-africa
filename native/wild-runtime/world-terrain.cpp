#include "world-frame.h"
#include "world-center-geometry.h"
#include <json.hpp>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <charconv>
#include <cstring>
#include <cstdlib>
#include <limits>
#include <mutex>
#include <set>
#include <stdexcept>
#include <string>
#include <tuple>

// These are the C ABI of the same generator used by spatial-world.js.  The
// generator's buffers and world are process-global, so copy every selected
// chunk while holding one lock and never retain its pointers in WorldFrame.
extern "C" {
int spatial_generate_biome(uint32_t, int, int, int);
int spatial_add_chunk(int, int);
int spatial_select_chunk(int, int);
float *spatial_heights_ptr();
float *spatial_colors_ptr();
unsigned char *spatial_ground_mask_ptr();
float *spatial_water_triangles_ptr();
int spatial_water_vertex_count();
float spatial_water_shore_anywhere(float, float);
float spatial_fluid_level_anywhere(float, float);
float spatial_wetland_mask_resident(float, float);
void *spatial_props_ptr();
int spatial_prop_count();
int32_t *spatial_removed_prop_restore_ptr(int);
int spatial_restore_removed_props(int);
float *spatial_settlement_batch_ptr();
int spatial_apply_settlement_batch(int, int);
}
namespace {
using Json = nlohmann::json;
struct NativeProp {
    float x, z, y, radius, scale, yaw;
    int32_t slot, group, gx, gz;
};
static_assert(sizeof(NativeProp) == 40, "Unexpected spatial prop ABI");
std::mutex generatorMutex;
constexpr int side = 48, grid = 49;
const std::array<const char *, 6> biomeNames = {"sabana",   "gran-rio",   "manglares",
                                                "volcanes", "gran-canon", "desierto"};
const std::array<int, 6> biomeCodes = {0, 2, 4, 3, 5, 1};
void require(bool ok, const char *why) {
    if (!ok)
        throw std::runtime_error(why);
}
double finite(const Json &value, const char *why) {
    require(value.is_number(), why);
    double x = value.get<double>();
    require(std::isfinite(x), why);
    return x;
}
uint32_t seed32(const std::string &value) {
    char *end = nullptr;
    const double number = std::strtod(value.c_str(), &end);
    require(end != value.c_str() && *end == '\0' && std::isfinite(number), "Invalid campaign seed");
    double n = std::fmod(std::trunc(number), 4294967296.0);
    if (n < 0)
        n += 4294967296.0;
    return uint32_t(n);
}
int chunkCoordinate(double value) {
    const double n = std::floor((value + 24.0) / 48.0);
    require(std::isfinite(n) && n >= -999998 && n <= 999998, "World focus outside supported chunk range");
    return int(n);
}
using Key = std::tuple<int32_t, int32_t, int32_t>;
std::set<Key> suppressedProps(const Json &state) {
    std::set<Key> keys;
    const auto &rows = state.at("suppressed");
    require(rows.is_array() && rows.size() <= 100000, "Invalid suppressed list");
    for (const auto &item : rows) {
        require(item.is_string(), "Invalid suppressed prop");
        const auto id = item.get<std::string>();
        require(id.rfind("spatial:", 0) == 0, "Invalid suppression prefix");
        const char *next = id.data() + 8;
        const char *end = id.data() + id.size();
        auto read = [&](bool last) {
            int value = 0;
            const auto part = std::from_chars(next, end, value);
            require(part.ec == std::errc{} && (last ? part.ptr == end : part.ptr != end && *part.ptr == ':'),
                    "Invalid prop key");
            next = last ? end : part.ptr + 1;
            return value;
        };
        const int g = read(false), x = read(false), z = read(true);
        require(g >= 0 && g <= 5, "Unsupported suppressed prop identity");
        require(keys.emplace(g, x, z).second, "Duplicate suppressed prop");
    }
    return keys;
}
void restoreSuppressed(const std::set<Key> &keys) {
    if (keys.empty())
        return;
    auto *ptr = spatial_removed_prop_restore_ptr(int(keys.size()));
    require(ptr != nullptr, "Could not allocate prop suppressions");
    for (const auto &[g, x, z] : keys) {
        *ptr++ = g;
        *ptr++ = x;
        *ptr++ = z;
    }
    require(spatial_restore_removed_props(int(keys.size())) == 1, "Could not restore prop suppressions");
}
using Point = std::array<double, 2>;
struct Site {
    double x, z, hx, hz, falloff;
};
const Json &centerGeometry() {
    static const Json geometry = Json::parse(worldCenterGeometry);
    return geometry;
}
std::vector<Point> centerFootprint(const Json &center, const Json &village, const Json &state) {
    const std::string culture =
        center.value("culture", village.value("culture", state.value("culture", std::string())));
    const auto &geometries = centerGeometry();
    require(geometries.contains(culture), "Unknown center geometry");
    const double x = finite(center.at("x"), "Invalid center x"),
                 z = finite(center.at("z"), "Invalid center z");
    const double yaw = center.contains("yaw") ? finite(center.at("yaw"), "Invalid center yaw") : 0,
                 c = std::cos(yaw), s = std::sin(yaw);
    std::vector<Point> points;
    for (const auto &p : geometries.at(culture).at("hull")) {
        require(p.is_array() && p.size() == 2, "Invalid center hull");
        const double px = finite(p[0], "Invalid hull x"), pz = finite(p[1], "Invalid hull z");
        points.push_back({x + px * c + pz * s, z - px * s + pz * c});
    }
    return points;
}
std::vector<Site> reconstructSettlements(const Json &state) {
    std::vector<Site> result;
    const bool canyon = state.at("biome") == "gran-canon";
    const bool network = state.value("mangroveNetwork", false),
               fitted = state.at("biome") == "manglares" && network &&
                        (state.value("mangroveSettlementVersion", 0) == 1 ||
                         state.value("mangroveSettlementVersion", 0) == 2);
    for (const auto &village : state.at("villages")) {
        const double vx = finite(village.at("x"), "Invalid village x"),
                     vz = finite(village.at("z"), "Invalid village z");
        const auto &buildings = village.at("buildings");
        require(buildings.is_array(), "Invalid village buildings");
        std::vector<std::vector<Point>> footprints;
        for (const auto &building : buildings) {
            if (building.value("kind", std::string()) == "Zona común")
                continue;
            require(building.contains("footprint") && building.at("footprint").is_array() &&
                        !building.at("footprint").empty(),
                    "Missing village footprint");
            std::vector<Point> points;
            for (const auto &p : building.at("footprint"))
                points.push_back(
                    {finite(p.at("x"), "Invalid footprint x"), finite(p.at("z"), "Invalid footprint z")});
            footprints.push_back(std::move(points));
        }
        const bool planned = village.contains("center") && village.at("center").is_object();
        const bool fixed = network && planned;
        std::vector<const Json *> centers, all;
        for (const auto &c : state.at("structures"))
            if (c.value("kind", std::string()) == "center" &&
                c.value("villageId", std::string()) == village.value("id", std::string())) {
                all.push_back(&c);
                if (!fixed && c.value("status", std::string()) != "ruined")
                    centers.push_back(&c);
            }
        if (planned) {
            const auto &p = village.at("center");
            const double px = finite(p.at("x"), "Invalid planned center x"),
                         pz = finite(p.at("z"), "Invalid planned center z");
            const double pyaw = p.contains("yaw") ? finite(p.at("yaw"), "Invalid planned yaw") : 0;
            const std::string pc = p.value("culture", village.value("culture", std::string()));
            const bool same = std::any_of(centers.begin(), centers.end(), [&](const Json *c) {
                return std::hypot(finite(c->at("x"), "Invalid center x") - px,
                                  finite(c->at("z"), "Invalid center z") - pz) < .01 &&
                       std::abs((c->contains("yaw") ? finite(c->at("yaw"), "Invalid center yaw") : 0) -
                                pyaw) < 1e-6 &&
                       c->value("culture", village.value("culture", std::string())) == pc;
            });
            if (!same)
                centers.push_back(&p);
        }
        if (footprints.empty() && centers.empty() && !all.empty())
            centers = all;
        for (const Json *center : centers)
            footprints.push_back(centerFootprint(*center, village, state));
        if (footprints.empty())
            continue; // Pre-bootstrap new game: no site has been selected yet.
        if (canyon || fitted) {
            for (const auto &poly : footprints) {
                double minX = poly[0][0], maxX = minX, minZ = poly[0][1], maxZ = minZ;
                for (const auto &p : poly) {
                    minX = std::min(minX, p[0]);
                    maxX = std::max(maxX, p[0]);
                    minZ = std::min(minZ, p[1]);
                    maxZ = std::max(maxZ, p[1]);
                }
                result.push_back({(minX + maxX) / 2, (minZ + maxZ) / 2, (maxX - minX) / 2 + 1.25,
                                  (maxZ - minZ) / 2 + 1.25,
                                  fitted && state.value("mangroveSettlementVersion", 0) == 2 ? 1. : 6.});
            }
        } else {
            double hx = 0, hz = 0;
            for (const auto &poly : footprints)
                for (const auto &p : poly) {
                    hx = std::max(hx, std::abs(p[0] - vx));
                    hz = std::max(hz, std::abs(p[1] - vz));
                }
            result.push_back({vx, vz, hx + 1.25, hz + 1.25, 6});
        }
    }
    return result;
}
void applySettlements(const std::vector<Site> &sites) {
    require(sites.size() <= 256, "Too many settlement sites");
    auto *dst = spatial_settlement_batch_ptr();
    require(dst != nullptr, "Settlement buffer unavailable");
    for (const auto &site : sites) {
        require(std::isfinite(site.x) && std::isfinite(site.z) && std::isfinite(site.hx) &&
                    std::isfinite(site.hz) && site.hx > 0 && site.hx <= 100 && site.hz > 0 &&
                    site.hz <= 100 && site.falloff >= .25 && site.falloff <= 6,
                "Settlement outside supported bounds");
        *dst++ = float(site.x);
        *dst++ = float(site.z);
        *dst++ = float(site.hx);
        *dst++ = float(site.hz);
        *dst++ = float(site.falloff);
    }
    if (!sites.empty())
        require(spatial_apply_settlement_batch(int(sites.size()), 1) == int(sites.size()),
                "Could not restore settlement terrain");
}
void restoreSettlements(const Json &state, uint32_t seed) {
    if (!state.contains("workerNativeAuthorityCheckpoint") ||
        state["workerNativeAuthorityCheckpoint"].is_null()) {
        applySettlements(reconstructSettlements(state));
        return;
    }
    const auto &cp = state.at("workerNativeAuthorityCheckpoint").at("spatialState");
    require(cp.at("seed").is_number_unsigned() && cp.at("seed").get<uint64_t>() == seed,
            "Checkpoint seed differs");
    const auto &sites = cp.at("settlements");
    require(sites.is_array() && sites.size() <= 256, "Invalid settlement checkpoint");
    std::vector<Site> restored;
    restored.reserve(sites.size());
    for (const auto &site : sites) {
        const double x = finite(site.at("x"), "Invalid settlement x"),
                     z = finite(site.at("z"), "Invalid settlement z"),
                     hx = finite(site.at("hx"), "Invalid settlement hx"),
                     hz = finite(site.at("hz"), "Invalid settlement hz"),
                     falloff = site.contains("waterFalloff")
                                   ? finite(site.at("waterFalloff"), "Invalid settlement falloff")
                                   : 6;
        require(hx > 0 && hx <= 100 && hz > 0 && hz <= 100 && falloff >= .25 && falloff <= 6,
                "Settlement outside supported bounds");
        restored.push_back({x, z, hx, hz, falloff});
    }
    applySettlements(restored);
}
template <class T> void copyBuffer(std::vector<T> &out, const T *ptr, size_t count, const char *why) {
    require(count == 0 || ptr != nullptr, why);
    if (count)
        out.assign(ptr, ptr + count);
}
WorldChunk readChunk(int cx, int cz) {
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
} // namespace

float WorldFrame::heightAt(float px, float pz) const {
    if (!std::isfinite(px) || !std::isfinite(pz))
        return std::numeric_limits<float>::quiet_NaN();
    const int cx = chunkCoordinate(px), cz = chunkCoordinate(pz);
    const auto it = std::find_if(chunks.begin(), chunks.end(),
                                 [&](const WorldChunk &c) { return c.cx == cx && c.cz == cz; });
    if (it == chunks.end() || it->heights.size() != grid * grid)
        return std::numeric_limits<float>::quiet_NaN();
    const double x = double(px) - cx * side + 24, z = double(pz) - cz * side + 24;
    const int ix = std::clamp(int(std::floor(x)), 0, side - 1),
              iz = std::clamp(int(std::floor(z)), 0, side - 1);
    const double fx = x - ix, fz = z - iz;
    const auto &h = it->heights;
    const int a = iz * grid + ix, b = a + 1, d = a + grid, c = d + 1;
    return float(fx + fz <= 1 ? h[a] + fx * (h[b] - h[a]) + fz * (h[d] - h[a])
                              : h[b] * (1 - fz) + h[d] * (1 - fx) + h[c] * (fx + fz - 1));
}

// One continuous field for the resident square. Long water triangles span
// banks and deep channels, so their corner heights cannot describe the bed.
// The RG height and B shore encoding follows webgpu-water-bed.js.
static void prepareWaterBed(WorldFrame &frame, int cx, int cz, int radius) {
    if (std::none_of(frame.chunks.begin(), frame.chunks.end(),
                     [](const WorldChunk &c) { return !c.water.empty(); }))
        return;
    auto &bed = frame.bed;
    const int extent = side * (2 * radius + 1);
    bed.size = extent * 2 + 1;
    bed.pixels.resize(size_t(bed.size) * bed.size * 4);
    float low = 0, high = 4;
    for (const auto &chunk : frame.chunks) {
        const auto range = std::minmax_element(chunk.heights.begin(), chunk.heights.end());
        low = std::min(low, *range.first);
        high = std::max(high, *range.second);
    }
    bed.low = low;
    bed.span = high - low;
    const float minX = float(cx * side - extent / 2), minZ = float(cz * side - extent / 2);
    const float maxX = std::nextafter(minX + extent, minX), maxZ = std::nextafter(minZ + extent, minZ);
    for (const auto &chunk : frame.chunks) {
        if (chunk.water.empty())
            continue;
        const int left = (chunk.cx - cx + radius) * side * 2, top = (chunk.cz - cz + radius) * side * 2;
        for (int j = top; j <= top + side * 2; ++j) {
            const float z = std::min(minZ + j * .5f, maxZ);
            for (int i = left; i <= left + side * 2; ++i) {
                const float x = std::min(minX + i * .5f, maxX);
                float height, shore;
                if (frame.biome == 2) {
                    // Same wetland profile as spatial-prepared-water.inc.
                    const float mask = spatial_wetland_mask_resident(x, z);
                    require(std::isfinite(mask), "Missing wetland mask");
                    height = 3.34f - 3.f * std::max(0.f, mask - .61f);
                    shore = std::abs(mask - .61f) * 52.f;
                } else {
                    height = frame.heightAt(x, z);
                    shore = spatial_water_shore_anywhere(x, z);
                }
                require(std::isfinite(height) && std::isfinite(shore), "Missing water bed");
                const auto value = std::lround(65535.f * std::clamp((height - low) / bed.span, 0.f, 1.f));
                const size_t p = (size_t(j) * bed.size + i) * 4;
                bed.pixels[p] = uint8_t(value >> 8);
                bed.pixels[p + 1] = uint8_t(value);
                bed.pixels[p + 2] = uint8_t(std::lround(255.f * std::clamp(shore / 4.f, 0.f, 1.f)));
                bed.pixels[p + 3] = 255;
            }
        }
    }
}

WorldFrame generateWorld(const Campaign &game) {
    std::lock_guard<std::mutex> lock(generatorMutex);
    require(game.biome >= 0 && game.biome < 6, "Unsupported biome index");
    const Json state = Json::parse(game.snapshot);
    require(state.at("biome") == biomeNames[size_t(game.biome)], "Campaign biome differs from snapshot");
    require(state.at("seed").get<std::string>() == game.seed, "Campaign seed differs from snapshot");
    const uint32_t seed = seed32(game.seed);
    const auto &villages = state.at("villages");
    require(villages.is_array() && !villages.empty(), "Missing village");
    const auto &village = villages[0];
    double x = finite(village.at("x"), "Invalid village x"), z = finite(village.at("z"), "Invalid village z");
    // Match farmHomeFocus: the first intact built center, otherwise village 1.
    // A planned center contributes to terrain flattening, but is not the focus.
    for (const auto &s : state.at("structures"))
        if (s.value("kind", std::string()) == "center" && s.value("status", std::string()) == "intact") {
            x = finite(s.at("x"), "Invalid center x");
            z = finite(s.at("z"), "Invalid center z");
            break;
        }
    int biome = biomeCodes[size_t(game.biome)];
    if (biome == 4) {
        const bool fresh =
            state.value("initialPreparation", false) && !state.contains("wildEngineWorldVersion");
        if (state.value("mangroveNetwork", false) || fresh)
            biome = 8;
        else if (state.value("mangroveChannels", false))
            biome = 7;
    }
    const int cx = chunkCoordinate(x), cz = chunkCoordinate(z);
    require(spatial_generate_biome(seed, biome, cx, cz) >= 0, "Native world generation failed");
    restoreSettlements(state, seed);
    restoreSuppressed(suppressedProps(state));
    WorldFrame frame;
    frame.seed = seed;
    frame.villageX=village.at("x").get<float>();
    frame.villageZ=village.at("z").get<float>();
    frame.biome = game.biome;
    frame.culture = game.culture;
    frame.x = float(x);
    frame.z = float(z);
    constexpr int radius = 2;
    frame.chunks.reserve((2 * radius + 1) * (2 * radius + 1));
    for (int dz = -radius; dz <= radius; dz++)
        for (int dx = -radius; dx <= radius; dx++) {
            const int ax = cx + dx, az = cz + dz;
            if (dx || dz)
                require(spatial_add_chunk(ax, az) > 0, "Native chunk generation failed");
            require(spatial_select_chunk(ax, az) > 0, "Native chunk selection failed");
            frame.chunks.push_back(readChunk(ax, az));
        }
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
    frame.y = frame.heightAt(frame.x, frame.z);
    require(std::isfinite(frame.y), "Missing focus height");
    return frame;
}
