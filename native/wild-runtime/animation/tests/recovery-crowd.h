#pragma once
#include "recovery-file.h"
#include "recovery-lifecycle.h"
#include "recovery-profile.h"
#include "recovery-transfer.h"
#include <json.hpp>
#include <array>
#include <chrono>
#include <cmath>
#include <cstring>
#include <iostream>
#include <memory>
#include <stdexcept>

namespace wild::animation {
namespace crowd_test {
struct Assets {
    MotionAsset asset;
    RecoveryClip clip;
    SupportAsset support;
    Assets(const std::filesystem::path &packs, const std::string &name)
        : asset(loadMotionFile(packs / (name + ".wgm2"))), clip(loadRecovery(asset, packs)),
          support(loadSupportFile(packs / (name + ".recovery.wgs1"))) {}
};
struct Actor {
    const Assets &shared;
    RecoveryLaunch launch;
    motion::RecoveryInstance instance;
    Actor(const Assets &a, const std::filesystem::path &packs, const WorldFrame &world, int i)
        : shared(a), launch(recoveryLaunch(a.asset, packs, world, float((i % 5 - 2) * 6), i < 5 ? -4.f : 4.f,
                                           .4f + i * .23f)),
          instance(a.asset, launch.links, a.clip, a.support) {}
};
// Hash only the defined float components, outside the measured interval.
inline std::uint64_t digest(const Actor &actor) {
    const auto *palette = actor.instance.palette();
    if (!palette || !actor.instance.view().bones)
        throw std::runtime_error("Missing crowd pose");
    std::uint64_t hash = 14695981039346656037ull;
    for (std::size_t j = 0; j < actor.shared.asset.rig.jointCount(); ++j)
        for (float value : palette[j].v) {
            if (!std::isfinite(value))
                throw std::runtime_error("Nonfinite crowd palette");
            std::uint32_t bits;
            std::memcpy(&bits, &value, sizeof bits);
            hash = (hash ^ bits) * 1099511628211ull;
        }
    return hash;
}
} // namespace crowd_test

inline void checkRecoveryCrowd(const std::filesystem::path &packs, const std::size_t &calls,
                               const std::size_t &bytes) {
    using namespace crowd_test;
    Campaign campaign;
    campaign.biome = 0;
    campaign.seed = "712";
    campaign.snapshot =
        R"({"biome":"sabana","seed":"712","initialPreparation":true,"villages":[{"id":"village-1","x":0,"z":0,"buildings":[]}],"structures":[],"suppressed":[]})";
    auto world = generateWorld(campaign);
    auto surface = [](void *ctx, double x, double z) -> double {
        return static_cast<const WorldFrame *>(ctx)->heightAt(float(x), float(z));
    };
    std::vector<physics::TerrainTile> tiles;
    for (const auto &c : world.chunks)
        tiles.push_back({c.cx, c.cz, c.heights.data(), c.heights.size()});
    const physics::TerrainView terrain{tiles.data(), tiles.size()};
    const char *names[] = {"buffalo", "rhino", "hyena", "lion", "warthog"};
    std::array<std::unique_ptr<Assets>, 5> assets;
    for (int i = 0; i < 5; ++i)
        assets[i] = std::make_unique<Assets>(packs, names[i]);
    std::array<std::unique_ptr<Actor>, 10> actors;
    const auto preparationBytes = bytes;
    for (int i = 0; i < 10; ++i)
        actors[i] = std::make_unique<Actor>(*assets[i % 5], packs, world, i);
    const auto setup = bytes - preparationBytes;
    const auto first = calls;
    for (auto &actor : actors)
        checkRecoveryLifecycle(actor->instance, actor->launch, terrain, surface, &world);
    if (calls != first)
        throw std::runtime_error("Lifecycle allocated");
    std::cout << "crowd setupRequestedBytes=" << setup << " actorStructBytes=" << sizeof(Actor)
              << " lifecycleNewCalls=0\n";
    // Replay the same instances in differently sized batches. A change to an
    // earlier actor's pose indicates stale state or shared writable scratch.
    std::array<std::array<std::uint64_t, 10>, 393> reference{};
    std::size_t joints = 0;
    for (const auto &a : actors)
        joints += a->shared.asset.rig.jointCount();
    // -1 measures without publishing, 0 consumes only the last pose.
    struct Run {
        int count, period;
    };
    for (const auto [count, period] :
         std::array<Run, 6>{{{1, -1}, {5, -1}, {10, -1}, {10, 0}, {10, 7}, {10, 1}}}) {
        const auto exchangeStart = bytes;
        std::unique_ptr<TransferProbe> transfer;
        if (period >= 0)
            transfer = std::make_unique<TransferProbe>(joints);
        const auto exchangeBytes = bytes - exchangeStart;
        RecoveryProfile timings(count);
        const auto mark = calls;
        for (int i = 0; i < count; ++i) {
            auto &a = *actors[i];
            a.instance.reset();
            if (!a.instance.start(a.launch.standing(), a.launch.frame, a.launch.fitted))
                throw std::runtime_error("Crowd start failed");
        }
        using Clock = std::chrono::steady_clock;
        for (int tick = 0; tick < 393; ++tick) {
            const auto start = Clock::now();
            for (int i = 0; i < count; ++i) {
                auto &a = actors[i]->instance;
                if (tick == 150 && !a.beginRise(surface, &world))
                    throw std::runtime_error("Crowd rise failed");
                if (!(tick < 150 ? a.fallStep(terrain) : a.riseStep(surface, &world)))
                    throw std::runtime_error("Crowd step failed");
            }
            const auto end = Clock::now();
            if (transfer)
                transfer->step(actors, tick, period);
            timings.add(tick >= 150, std::chrono::duration<double, std::micro>(end - start).count());
            for (int i = 0; i < count; ++i) {
                const auto hash = digest(*actors[i]);
                auto &prior = reference[tick][i];
                if (prior && prior != hash)
                    throw std::runtime_error("Crowd replay changed");
                prior = hash;
                if (i >= 5 && hash == reference[tick][i - 5])
                    throw std::runtime_error("Shared poses in crowd");
            }
        }
        for (int i = 0; i < count; ++i)
            if (actors[i]->instance.riseStep(surface, &world) || actors[i]->instance.palette())
                throw std::runtime_error("Rise past end");
        if (mark != calls)
            throw std::runtime_error("Crowd step allocated");
        timings.report();
        if (transfer) {
            std::cout << "probeRequestedBytes=" << exchangeBytes << " ";
            transfer->report(period);
        }
        std::cout << "crowd actors=" << count << " ticks=393 newCalls=0\n";
    }
}
} // namespace wild::animation
