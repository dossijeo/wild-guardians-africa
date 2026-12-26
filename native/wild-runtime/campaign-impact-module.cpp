// Native and Wasm boundary for the headless campaign driver. Each instance owns one
// workspace. Data is supplied only on admission, terrain change or strike.
// No callbacks, canvas, scene graph, renderer clock or per-tick JSON.
#include "motion/campaign-impact.h"
#include "motion/campaign-animal.h"
#include "motion/live-hit.h"
#include "physics/terrain-detail.h"
#include "physics/pair-world.h"
#include <utility>
#include "campaign-physics/campaign-core.h"
#include <array>
#include <memory>
#include <limits>
#include <cmath>

using namespace wild;
constexpr unsigned samples = 49 * 49;
struct Driver {
    std::array<char, 8192> input;
    std::unique_ptr<motion::ImpactAssets> assets;
    std::unique_ptr<motion::CampaignImpact> player;
    // Stable storage for tile samples. Growing the lookup table does not
    // invalidate the pointers used by the fixed-step contact solver.
    std::vector<std::unique_ptr<float[]>> pages;
    std::vector<physics::TerrainTile> terrain;
    std::vector<physics::ContactBox> obstacles;
    std::filesystem::path motionPath = std::filesystem::u8path("/motion");
    std::uint64_t id = 0;
    bool valid = false;
    std::array<double, 3> origin{};
    physics::TerrainView view() const noexcept {
        return {terrain.data(), terrain.size(), {obstacles.data(), obstacles.size()}};
    }
    static double surface(void *ctx, double x, double z) noexcept {
        double y, dx, dz;
        return physics::terrain_detail::Sampler(static_cast<Driver *>(ctx)->view()).sample(x, z, y, dx, dz)
                   ? y
                   : std::numeric_limits<double>::quiet_NaN();
    }
};
#define WG WG_API
WG Driver *wg_create() noexcept {
    try {
        return new Driver{};
    } catch (...) {
        return nullptr;
    }
}
WG void wg_destroy(Driver *d) noexcept { delete d; }
WG int wg_set_motion_path(Driver *d, const char *path) noexcept try {
    if (!d || d->id || !path || !*path) return 0;
    auto next = std::filesystem::u8path(path);
    if (!std::filesystem::is_directory(next)) return 0;
    d->player.reset(); d->assets.reset(); d->motionPath = std::move(next); d->valid = false;
    return 1;
} catch (...) { return 0; }
WG char *wg_input(Driver *d, unsigned bytes) noexcept {
    return d && bytes && bytes <= d->input.size() ? d->input.data() : nullptr;
}
// The caller may write exactly 2401 floats between simulation steps.
WG float *wg_tile(Driver *d, int x, int z) noexcept try {
    if (!d)
        return nullptr;
    d->valid = false;
    for (size_t i = 0; i < d->terrain.size(); ++i)
        if (d->terrain[i].cx == x && d->terrain[i].cz == z)
            return d->pages[i].get();
    if (d->terrain.size() >= 256)
        return nullptr;
    auto page = std::make_unique<float[]>(samples);
    if (d->pages.size() == d->pages.capacity())
        d->pages.reserve(std::max<size_t>(8, d->pages.size() * 2));
    d->terrain.push_back({x, z, page.get(), samples});
    d->pages.push_back(std::move(page));
    return d->pages.back().get();
} catch (...) {
    return nullptr;
}
WG void wg_clear_boxes(Driver *d) noexcept {
    if (d) {
        d->valid = false;
        d->obstacles.clear();
    }
}
WG int wg_box(Driver *d, double x, double y, double z, double X, double Y, double Z) noexcept try {
    if (!d || d->obstacles.size() >= 4096)
        return 0;
    physics::ContactBox box{{x, y, z}, {X, Y, Z}};
    for (unsigned i = 0; i < 3; i++)
        if (!std::isfinite(box.min[i]) || !std::isfinite(box.max[i]) || box.min[i] >= box.max[i])
            return 0;
    d->obstacles.push_back(box);
    d->valid = false;
    return 1;
} catch (...) {
    return 0;
}
// Input is the ordinary campaign row with its confirmed magicImpact. The
// canonical species whitelist is checked before composing any asset paths.
WG int wg_start(Driver *d, unsigned bytes, double source, double since) noexcept try {
    if (!wg_input(d, bytes) || d->id)
        return 0;
    const auto row = nlohmann::json::parse(d->input.data(), d->input.data() + bytes);
    motion::CampaignAnimal animal{};
    motion::LiveHit hit{};
    if (motion::readCampaignAnimal(row, animal) != motion::AnimalRead::ready ||
        !motion::readLiveHit(row, animal.state.id, hit) || source < hit.key)
        return 0;
    if (!d->assets || d->assets->motion->asset.species != animal.species) {
        const auto &packs = d->motionPath;
        auto motionData = std::make_shared<const motion::AnimalMotion>(packs, std::string(animal.species));
        auto assets = std::make_unique<motion::ImpactAssets>(packs, std::move(motionData));
        auto player = std::make_unique<motion::CampaignImpact>(*assets);
        d->player = std::move(player);
        d->assets = std::move(assets);
    }
    if (!d->player->start(animal, hit.hit, hit.radius, hit.key, source, since, Driver::surface, d))
        return 0;
    d->id = hit.id;
    d->valid = false;
    return 1;
} catch (...) {
    return 0;
}
// A second confirmed strike is an event, never a request to replace an
// already-owned rig. The provider must advance to the confirmation first.
WG int wg_strike(Driver *d, unsigned bytes, double heading, double confirmed) noexcept try {
    if (!wg_input(d, bytes) || !d->id || !d->valid)
        return 0;
    const auto row = nlohmann::json::parse(d->input.data(), d->input.data() + bytes);
    motion::LiveHit hit{};
    if (!motion::readLiveHit(row, d->id, hit) || row.at("species") != d->assets->motion->asset.species ||
        hit.key > hit.hit.at)
        return 0;
    const bool ok = d->player->strike(hit.hit, heading, confirmed);
    if (ok || !d->player->ready())
        d->valid = false;
    return ok;
} catch (...) {
    return 0;
}
// -1 rejected, 0 debt pending, 1..5 falling, rolling, rising, generic, complete.
WG int wg_step(Driver *d, double elapsed, unsigned budget) noexcept {
    if (!d || !d->id)
        return -1;
    d->valid = false;
    if (!d->player->update(elapsed, budget, d->view(), Driver::surface, d))
        return -1;
    if (!d->player->ready())
        return 0;
    if (!d->player->origin(Driver::surface, d, d->origin))
        return -1;
    d->valid = true;
    return static_cast<int>(d->player->phase());
}
namespace {
// One synchronous module instance per campaign. No borrowed handles are
// consumed outside the call that submitted them. Only the script boundary
// knows about handles; the contact pass sees the same rigs as the solver.
constexpr unsigned groupLimit = 128;
#if defined(__EMSCRIPTEN__)
static_assert(sizeof(Driver *) == sizeof(std::uint32_t));
#endif
struct StepGroup {
    unsigned submitted = 0;
    std::array<Driver *, groupLimit> actors{};
    std::array<double, groupLimit * 4> result{};
    std::array<physics::DynamicRig, groupLimit> rigs{};
    std::array<physics::PairBounds, groupLimit> shapes{};
    physics::PairStats stats{};
    bool update(unsigned count, double elapsed, unsigned budget) noexcept {
        // Accrue debt with the existing scheduler. Each actor keeps its own
        // confirmation clock, contact terrain and recovery ownership.
        std::uint64_t debt = 0;
        for (unsigned i = 0; i < count; ++i) {
            Driver *d = actors[i];
            if (!d || !d->id || !d->player)
                return false;
            for (unsigned j = 0; j < i; ++j)
                if (actors[j]->id == d->id)
                    return false;
        }
        for (unsigned i = 0; i < count; ++i)
            actors[i]->valid = false;
        for (unsigned i = 0; i < count; ++i) {
            auto *d = actors[i];
            if (!d->player->update(elapsed, 0, d->view(), Driver::surface, d))
                return false;
            debt = std::max(debt, d->player->pending());
        }
        if (debt > budget)
            return false;
        // Oldest tick first. An actor launched in this command has no debt
        // and must never exert an impulse on another actor's earlier ticks.
        for (; debt; --debt) {
            unsigned moving = 0;
            if (count > 1)
                for (unsigned i = 0; i < count; ++i) {
                    auto &player = *actors[i]->player;
                    if (player.pending() != debt)
                        continue;
                    auto rig = player.contactRig();
                    if (rig.bodies)
                        rigs[moving++] = rig;
                }
            if (moving > 1)
                for (unsigned i = 0; i < moving; ++i) {
                    if (!shapes[i].build(rigs[i]))
                        return false;
                    for (unsigned j = 0; j < i; ++j)
                        if (!physics::constrainRigs(rigs[j], shapes[j], rigs[i], shapes[i], stats))
                            return false;
                }
            for (unsigned i = 0; i < count; ++i) {
                auto *d = actors[i];
                if (d->player->pending() == debt &&
                    !d->player->update(elapsed, 1, d->view(), Driver::surface, d))
                    return false;
            }
        }
        for (unsigned i = 0; i < count; ++i) {
            auto *d = actors[i];
            if (!d->player->ready() || !d->player->origin(Driver::surface, d, d->origin))
                return false;
            result[i * 4] = static_cast<int>(d->player->phase());
            std::copy(d->origin.begin(), d->origin.end(), result.begin() + i * 4 + 1);
        }
        for (unsigned i = 0; i < count; ++i)
            actors[i]->valid = true;
        return true;
    }
};
StepGroup group;
} // namespace
WG Driver **wg_group_input(unsigned count) noexcept {
    group.submitted = count && count <= groupLimit ? count : 0;
    std::fill_n(group.actors.begin(), group.submitted, nullptr);
    return group.submitted ? group.actors.data() : nullptr;
}
WG const double *wg_step_group(unsigned count, double elapsed, unsigned budget) noexcept {
    if (count != std::exchange(group.submitted, 0u) || !count)
        return nullptr;
    return group.update(count, elapsed, budget) ? group.result.data() : nullptr;
}
// Optional aggregate diagnostics. Never queried by the renderer.
WG const double *wg_pair_stats() noexcept {
    static std::array<double, 5> values;
    const auto &s = group.stats;
    values = {double(s.tests), double(s.candidates), double(s.overlaps),
              s.tests ? std::sqrt(s.minRootSquared) : 0., s.maxDepth};
    return values.data();
}
// This is a proposed body origin. The navigation owner alone may accept
// displacement of the logical footprint.
WG const double *wg_origin(const Driver *d) noexcept { return d && d->valid ? d->origin.data() : nullptr; }
WG int wg_retains(const Driver *d, double dt) noexcept {
    return d && d->valid ? d->player->retainsThrough(dt) : -1;
}
WG unsigned wg_joints(const Driver *d) noexcept {
    return d && d->valid ? d->assets->motion->asset.rig.jointCount() : 0;
}
// Optional read-only view of packed column-major matrices, borrowed only
// until the next mutation. No palette crosses the script boundary on step.
WG const motion::JointMatrix *wg_palette(Driver *d) noexcept {
    if (!d || !d->valid)
        return nullptr;
    const auto pose = d->player->palette(Driver::surface, d);
    return pose.id == d->id && pose.count == wg_joints(d) ? pose.data : nullptr;
}
// Single synchronous Wasm publisher. Copy the borrowed block before the next wg_exit.
namespace {
bool validExitTransform(const motion::Transform &t) noexcept {
    for (double v : t.v)
        if (!std::isfinite(v))
            return false;
    const double n = t.v[3] * t.v[3] + t.v[4] * t.v[4] + t.v[5] * t.v[5] + t.v[6] * t.v[6];
    return t.v[7] > 0 && t.v[8] > 0 && t.v[9] > 0 && std::abs(n - 1.) < 1e-5;
}
motion::PoseView exitView(const Driver *d) noexcept {
    if (!d || !d->valid || !d->id || !d->player)
        return {};
    const auto p = d->player->completedPose();
    if (!p.bones || !p.count || p.count > 256 || !validExitTransform(p.root) || !validExitTransform(p.model))
        return {};
    for (size_t i = 0; i < p.count; ++i)
        if (!validExitTransform(p.bones[i]))
            return {};
    return p;
}
} // namespace
WG unsigned wg_exit_bones(const Driver *d) noexcept { return static_cast<unsigned>(exitView(d).count); }
WG const motion::Transform *wg_exit(Driver *d, double acceptedX, double acceptedZ) noexcept {
    if (!std::isfinite(acceptedX) || !std::isfinite(acceptedZ))
        return nullptr;
    const auto p = exitView(d);
    if (!p.bones || !std::isfinite(d->origin[0]) || !std::isfinite(d->origin[2]))
        return nullptr;
    auto root = p.root;
    root.v[0] += acceptedX - d->origin[0];
    root.v[2] += acceptedZ - d->origin[2];
    if (!validExitTransform(root))
        return nullptr;
    static std::array<motion::Transform, 258> exitPose{};
    exitPose[0] = root;
    exitPose[1] = p.model;
    for (size_t i = 0; i < p.count; ++i)
        exitPose[i + 2] = p.bones[i];
    return exitPose.data();
}
WG void wg_reset(Driver *d) noexcept {
    if (!d)
        return;
    if (d->player)
        d->player->reset();
    d->id = 0;
    d->valid = false;
}
