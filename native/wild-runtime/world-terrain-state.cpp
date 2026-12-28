#include "world-terrain-state.h"
#include "world-center-geometry.h"
#include <algorithm>
#include <charconv>
#include <cmath>
#include <cstdlib>
#include <set>
#include <stdexcept>
#include <string>
#include <tuple>

extern "C" {
int spatial_body_count();
int spatial_generate_biome(uint32_t, int, int, int);
int spatial_add_chunk(int, int);
int spatial_select_chunk(int, int);
int32_t *spatial_removed_prop_restore_ptr(int);
int spatial_restore_removed_props(int);
float *spatial_settlement_batch_ptr();
int spatial_apply_settlement_batch(int, int);
}

namespace wild::terrain {
using Json = nlohmann::json;
namespace {
std::mutex generatorMutex;
bool campaignActive = false;
}

World::World(Use use) : frame(generatorMutex) {
    if (campaignActive) throw std::logic_error("Campaign already owns terrain");
    if (use == Use::Campaign) {
        if (spatial_body_count()) throw std::logic_error("Spatial registry still in use");
        campaignActive = true;
        frame.unlock();
    }
}

World::~World() {
    if (!frame.owns_lock()) {
        std::lock_guard<std::mutex> lock(generatorMutex);
        campaignActive = false;
    }
}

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
bool World::covers(double px,double pz) const {
    auto contains=[](double value,int center) {
        const double cell=std::floor((value+side*.5)/side);
        return std::abs(cell-center)<=radius;
    };
    return contains(px,cx) && contains(pz,cz);
}

int World::coordinate(double value) {
    const double n = std::floor((value + side*.5) / side);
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
const Json &centerGeometry() {
    static const Json geometry = Json::parse(worldCenterGeometry);
    return geometry;
}
const Json &villageDesigns() {
    static const Json designs = [] {
        Json result = Json::object();
        for (const auto &design : worldVillageDesigns)
            result[design.culture] = Json::parse(design.buildings);
        return result;
    }();
    return designs;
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
std::vector<Site> reconstructSettlements(const Json &state,size_t limit) {
    std::vector<Site> result;
    const bool canyon = state.at("biome") == "gran-canon";
    const bool network = state.value("mangroveNetwork", false),
               fitted = state.at("biome") == "manglares" && network &&
                        (state.value("mangroveSettlementVersion", 0) == 1 ||
                         state.value("mangroveSettlementVersion", 0) == 2);
    for (const auto &village : state.at("villages")) {
        if (!limit) break;
        --limit;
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
        // Once there are several villages, reassigning a work center to a
        // nearer entrance cannot stretch a foundation across the valley.
        const bool fixed = (network && planned) || state.at("villages").size()>1;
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

void World::open(const Json &state) {
    if (biome >= 0) throw std::logic_error("Repeated terrain initialization");
    const auto &name = state.at("biome");
    const auto it = std::find(biomeNames.begin(),biomeNames.end(),name);
    require(it != biomeNames.end(), "Unsupported campaign biome");
    biome = int(it - biomeNames.begin());
    seed = seed32(state.at("seed").get_ref<const std::string &>());
    const auto &villages = state.at("villages");
    require(villages.is_array() && !villages.empty(), "Missing village");
    const auto &village = villages[0];
    x = finite(village.at("x"), "Invalid village x");
    z = finite(village.at("z"), "Invalid village z");
    // Match farmHomeFocus: the first intact built center, otherwise village 1.
    // A planned center contributes to terrain flattening, but is not the focus.
    for (const auto &s : state.at("structures"))
        if (s.value("kind", std::string()) == "center" && s.value("status", std::string()) == "intact") {
            x = finite(s.at("x"), "Invalid center x");
            z = finite(s.at("z"), "Invalid center z");
            break;
        }
    int generator = biomeCodes[size_t(biome)];
    if (generator == 4) {
        const bool fresh =
            state.value("initialPreparation", false) && !state.contains("wildEngineWorldVersion");
        if (state.value("mangroveNetwork", false) || fresh)
            generator = 8;
        else if (state.value("mangroveChannels", false))
            generator = 7;
    }
    cx = coordinate(x);
    cz = coordinate(z);
    require(spatial_generate_biome(seed, generator, cx, cz) >= 0, "Native world generation failed");
    restoreSettlements(state, seed);
    restoreSuppressed(suppressedProps(state));
}

void World::load(int ax, int az) const {
    if (biome < 0) throw std::logic_error("Terrain is not open");
    if (ax != cx || az != cz)
        require(spatial_add_chunk(ax,az) >= 0, "Native chunk generation failed");
}

void World::select(int ax, int az) const {
    load(ax,az);
    require(spatial_select_chunk(ax,az) > 0, "Native chunk selection failed");
}
} // namespace wild::terrain
