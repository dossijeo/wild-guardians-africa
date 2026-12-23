#pragma once
#include "../../motion/impact-sequence.h"
#include "../../motion/roll-player.h"
#include "../../motion/impact-fall.h"
#include "../../motion/rise-ground.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstring>
#include <cstdio>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkTimeout(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                         const RecoveryClip &recovery, const SupportAsset &samples,
                         const motion::PoseView &standing, physics::TerrainView terrain,
                         const physics::Hit &hit) {
    using namespace std::chrono;
    auto require = [](bool condition, const char *why) {
        if (!condition)
            throw std::runtime_error(why);
    };
    auto surface = [](void *, double, double) -> double { return 0.; };
    auto launch = std::make_unique<motion::ImpactLaunch>(asset, colliders);
    auto fall = std::make_unique<motion::ImpactFall>(asset, launch->links(), recovery);
    auto player = std::make_unique<motion::RollPlayer>(asset, recovery, samples, launch->links());
    auto sequence = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, samples);
    auto irregular = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, samples);
    std::array<motion::JointMatrix, 80> scratch{};
    const auto allocations = allocation_test::calls;
    require(launch->prepare(standing, hit, 0.) && fall->start(standing, *launch), "timeout fall start");
    while (fall->rest().reason() == physics::RollReason::none && fall->rest().ticks() <= 301)
        require(fall->step(terrain), "timeout fall step");
    require(fall->rest().reason() != physics::RollReason::none &&
                player->start(fall->standing(), *launch, fall->bodies()),
            "timeout roll start");
    unsigned roll = 0;
    while (player->session().drive().clock().state() == physics::RollState::running && roll < 451) {
        require(player->step(terrain), "timeout roll step");
        ++roll;
    }
    require(roll >= 210 && player->session().drive().clock().state() == physics::RollState::timeout,
            "fixture did not produce real timeout");
    const auto rolled = player->actorPalette(71);
    require(rolled.data && rolled.count <= scratch.size(), "invalid final roll");
    std::copy_n(rolled.data, rolled.count, scratch.data());
    require(player->beginRise(surface, nullptr) && player->generic(), "timeout did not choose generic rise");
    auto same = [](const motion::ActorPalette &a, const motion::ActorPalette &b) {
        return a.id == b.id && a.data && b.data && a.count == b.count && a.origin == b.origin &&
               std::memcmp(a.data, b.data, a.count * sizeof(motion::JointMatrix)) == 0;
    };
    auto supported = [&](const motion::ActorPalette &row) {
        double clearance = 0.;
        return row.data &&
               motion::riseClearance(samples, row.data, row.count, row.origin, surface, nullptr, clearance) &&
               clearance >= .01 - 1e-5;
    };
    const auto zero = player->actorPalette(71);
    require(supported(zero), "timeout generic age zero support");
    require(zero.count == rolled.count, "joint count changed on timeout");
    double entryDelta = 0.;
    for (std::size_t j = 0; j < zero.count; ++j)
        for (int k = 0; k < 16; ++k) {
            const bool position = k >= 12 && k <= 14;
            const double a = scratch[j].v[k] + (position ? rolled.origin[k - 12] : 0.);
            const double b = zero.data[j].v[k] + (position ? zero.origin[k - 12] : 0.);
            require(std::isfinite(a) && std::isfinite(b), "nonfinite timeout entry");
            entryDelta = std::max(entryDelta, std::abs(a - b));
        }
    require(entryDelta < 1e-4, "Lion discontinuity on roll timeout");
    require(sequence->start(71, standing, hit, 0.) && irregular->start(71, standing, hit, 0.),
            "timeout sequence start");
    std::uint64_t ticks = 0;
    auto advanceOne = [&] {
        const auto dt =
            nanoseconds((1000000000LL * (ticks + 1) + 59) / 60 - (1000000000LL * ticks + 59) / 60);
        require(sequence->advance(dt, 1, terrain, surface, nullptr), "timeout sequence tick");
        ++ticks;
    };
    while (sequence->phase() != motion::ImpactPhase::generic && ticks < 1000) {
        require(!sequence->complete() && sequence->phase() != motion::ImpactPhase::failed,
                "sequence ended before generic rise");
        advanceOne();
    }
    require(sequence->phase() == motion::ImpactPhase::generic && sequence->generic() &&
                sequence->fallTicks() == fall->rest().ticks() && sequence->rollTicks() == roll &&
                same(sequence->actorPalette(), zero),
            "timeout age-zero mismatch");
    for (unsigned i = 1; i <= 114; ++i) {
        require(player->riseStep(surface, nullptr), "manual generic rise tick");
        advanceOne();
        const auto row = sequence->actorPalette();
        require(same(row, player->actorPalette(71)) && supported(row), "generic tick or support mismatch");
        if (i < 114)
            require(!sequence->complete() && sequence->phase() == motion::ImpactPhase::generic,
                    "generic rise ended early");
    }
    require(sequence->complete() && sequence->phase() == motion::ImpactPhase::complete && sequence->generic(),
            "generic did not finish in 114 ticks");
    require(!sequence->contacts() && !irregular->contacts() && !player->contacts(),
            "Generic published authored contacts");
    const auto result = sequence->actorPalette();
    require(result.count <= scratch.size(), "projection capacity");
    const auto projected = sequence->project(surface, nullptr, scratch.data(), scratch.size());
    require(projected.data && projected.id == result.id && projected.count == result.count,
            "generic projection missing");
    for (std::size_t j = 0; j < result.count; ++j)
        for (int k = 0; k < 16; ++k) {
            const bool position = k >= 12 && k <= 14;
            const double a = result.data[j].v[k] + (position ? result.origin[k - 12] : 0.);
            const double b = projected.data[j].v[k] + (position ? projected.origin[k - 12] : 0.);
            require(std::isfinite(a) && std::isfinite(b) && std::abs(a - b) < 1e-4,
                    "projection changed world palette");
        }
    // Same exact duration grouped into six-tick blocks, with a two-tick budget.
    std::uint64_t sent = 0;
    while (sent < ticks) {
        const auto end = std::min<std::uint64_t>(sent + 6, ticks);
        const auto ns = (1000000000LL * end + 59) / 60 - (1000000000LL * sent + 59) / 60;
        require(irregular->advance(nanoseconds(ns), 2, terrain, surface, nullptr), "irregular advance");
        while (irregular->pending() && !irregular->complete())
            require(irregular->advance(nanoseconds(0), 2, terrain, surface, nullptr), "irregular debt");
        sent = end;
    }
    require(irregular->complete() && irregular->generic() && irregular->ticks() == sequence->ticks() &&
                irregular->fallTicks() == sequence->fallTicks() &&
                irregular->rollTicks() == sequence->rollTicks() && same(irregular->actorPalette(), result),
            "timeout cadence mismatch");
    std::printf("GENERIC_TIMEOUT %s fall=%u roll=%u ticks=%llu entry_world_delta=%.9g\n",
                asset.species.c_str(), sequence->fallTicks(), roll,
                static_cast<unsigned long long>(sequence->ticks()), entryDelta);
    sequence->reset();
    require(sequence->phase() == motion::ImpactPhase::empty && !sequence->generic() && !sequence->ticks() &&
                !sequence->actorPalette().data,
            "timeout reset retained state");
    require(sequence->start(71, standing, hit, 0.), "timeout restart");
    require(!sequence->advance(nanoseconds(-1), 1, terrain, surface, nullptr) &&
                sequence->phase() == motion::ImpactPhase::failed && !sequence->actorPalette().data,
            "timeout invalid clock did not invalidate");
    require(sequence->start(71, standing, hit, 0.) && !sequence->generic(), "restart after failure");
    require(allocation_test::calls == allocations, "timeout path allocated on test thread");
}
} // namespace wild::animation
