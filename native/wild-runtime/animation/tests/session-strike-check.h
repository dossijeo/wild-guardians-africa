#pragma once
#include "../../motion/impact-session.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <iostream>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkSessionStrike(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                               const RecoveryClip &recovery, const SupportAsset &samples,
                               const motion::PoseView &pose, const physics::Hit &hit,
                               physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto owner = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    const motion::ImpactSlot slots[] = {{asset.species, owner.get()}};
    motion::ImpactSession session(slots, 1);
    std::array<motion::JointMatrix, 80> saved{};
    const auto allocations = allocation_test::calls;
    constexpr std::uint64_t id = 71;
    double elapsed = hit.at;
    require(session.start(asset.species, id, pose, hit, 0., elapsed) && session.find(id) == owner.get(),
            "Session strike start failed");
    elapsed += .2;
    require(session.update(elapsed, 0, terrain, flat, nullptr) && !session.group().ready(),
            "Session debt missing");
    physics::Hit second = hit;
    second.at = elapsed;
    second.direction = {-.8, .2, .6};
    require(!session.strike(id, second, 0., elapsed), "Strike accepted with debt");
    require(session.update(elapsed, 120, terrain, flat, nullptr) && session.group().ready(),
            "Session debt drain failed");
    auto capture = [&](std::array<double, 3> &origin, std::size_t &count) {
        const auto row = owner->sequence().actorPalette();
        require(row.id == id && row.data && row.count && row.count <= saved.size(), "Missing strike palette");
        origin = row.origin;
        count = row.count;
        std::copy_n(row.data, count, saved.data());
    };
    auto compare = [&](const std::array<double, 3> &origin, std::size_t count, double tolerance) {
        const auto row = owner->sequence().actorPalette();
        require(row.id == id && row.data && row.count == count, "Strike palette identity changed");
        double worst = 0;
        for (std::size_t j = 0; j < count; ++j)
            for (int k = 0; k < 16; ++k) {
                const bool position = k >= 12 && k <= 14;
                const double a = saved[j].v[k] + (position ? origin[k - 12] : 0.);
                const double b = row.data[j].v[k] + (position ? row.origin[k - 12] : 0.);
                require(std::isfinite(a) && std::isfinite(b), "Nonfinite strike palette");
                worst = std::max(worst, std::abs(a - b));
            }
        require(worst <= tolerance, "Strike discontinuity");
    };
    require(owner->sequence().phase() == motion::ImpactPhase::falling, "Unexpected initial phase");
    std::array<double, 3> origin{};
    std::size_t count = 0;
    capture(origin, count);
    const auto firstTicks = owner->sequence().ticks();
    require(!session.strike(id + 1, second, 0., elapsed), "Wrong strike identity accepted");
    require(session.strike(id, second, 0., elapsed), "Fall strike failed");
    require(owner->sequence().ticks() == firstTicks &&
                owner->sequence().phase() == motion::ImpactPhase::falling,
            "Fall strike changed clock");
    compare(origin, count, 0.);
    require(!session.strike(id, second, 0., elapsed), "Duplicate fall strike accepted");
    compare(origin, count, 0.);
    unsigned guard = 0;
    while (owner->sequence().phase() != motion::ImpactPhase::rising &&
           owner->sequence().phase() != motion::ImpactPhase::generic && guard++ < 1500) {
        require(!owner->sequence().complete() && owner->sequence().phase() != motion::ImpactPhase::failed,
                "No rise reached");
        elapsed += 1. / 60.;
        require(session.update(elapsed, 4, terrain, flat, nullptr), "Session advance to rise failed");
    }
    require(owner->sequence().phase() == motion::ImpactPhase::rising ||
                owner->sequence().phase() == motion::ImpactPhase::generic,
            "Rise not reached");
    for (int i = 0; i < 5; ++i) {
        elapsed += 1. / 60.;
        require(session.update(elapsed, 4, terrain, flat, nullptr), "Rise step failed");
    }
    require(session.group().ready(), "Rise has debt");
    capture(origin, count);
    const auto riseTicks = owner->sequence().ticks();
    const auto falls = owner->sequence().fallTicks(), rolls = owner->sequence().rollTicks();
    physics::Hit third = second;
    third.at = elapsed;
    third.direction = {.6, .1, -.8};
    require(session.strike(id, third, 0., elapsed), "Rise strike failed");
    require(owner->sequence().phase() == motion::ImpactPhase::falling &&
                owner->sequence().ticks() == riseTicks && owner->sequence().fallTicks() == falls &&
                owner->sequence().rollTicks() == rolls && !owner->sequence().contacts(),
            "Rise strike retained old state");
    compare(origin, count, 0.);
    require(!session.strike(id, third, 0., elapsed), "Duplicate rise strike accepted");
    guard = 0;
    while (!owner->sequence().complete() && guard++ < 2200) {
        elapsed += 1. / 60.;
        require(session.update(elapsed, 4, terrain, flat, nullptr), "Strike continuation failed");
    }
    require(owner->sequence().complete() && owner->sequence().actorPalette().id == id,
            "Strike did not finish");
    require(session.release(id) && !session.find(id) && !owner->active() &&
                !owner->sequence().actorPalette().data,
            "Strike release failed");
    require(allocation_test::calls == allocations, "Session strike allocated");
    std::cout << "SESSION_STRIKE " << asset.species << " complete=1\n";
}
} // namespace wild::animation
