#pragma once
#include "../../motion/impact-sequence.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <iostream>
#include <limits>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkRelaunchGeneric(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                                 const RecoveryClip &recovery, const SupportAsset &samples,
                                 const motion::PoseView &pose, const physics::Hit &hit,
                                 physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto sequence = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, samples);
    std::array<motion::JointMatrix, 80> snapshot{};
    const auto allocations = allocation_test::calls;
    constexpr std::uint64_t id = 71;
    require(asset.species == "lion" && sequence->start(id, pose, hit, 0.), "Generic relaunch setup");
    std::uint64_t sent = 0;
    auto tick = [&] {
        const auto ns = (1000000000LL * (sent + 1) + 59) / 60 - (1000000000LL * sent + 59) / 60;
        require(sequence->advance(std::chrono::nanoseconds(ns), 1, terrain, flat, nullptr),
                "Generic tick failed");
        ++sent;
    };
    while (sequence->phase() != motion::ImpactPhase::generic && sent < 1000) {
        require(!sequence->complete() && sequence->phase() != motion::ImpactPhase::failed,
                "Fixture did not reach actual generic fallback");
        tick();
    }
    require(sequence->phase() == motion::ImpactPhase::generic && sequence->generic(),
            "No real timeout fallback");
    for (int i = 0; i < 20; ++i) {
        tick();
        require(sequence->phase() == motion::ImpactPhase::generic, "Generic ended early");
    }
    require(!sequence->contacts(), "Generic retained authored contacts");
    require(sequence->advance(std::chrono::milliseconds(10), 1, terrain, flat, nullptr) &&
                !sequence->pending(),
            "Cannot prepare substep fraction");
    const auto before = sequence->actorPalette();
    require(before.data && before.id == id && before.count > 0 && before.count <= snapshot.size(),
            "Missing generic pose");
    const auto origin = before.origin;
    const auto count = before.count;
    std::copy_n(before.data, count, snapshot.data());
    const auto ticks = sequence->ticks();
    const auto falls = sequence->fallTicks(), rolls = sequence->rollTicks();
    physics::Hit second = hit;
    second.at = hit.at + double(ticks) / 60. + .01;
    second.direction = {-.8, .2, .6};
    require(!sequence->relaunch(id + 1, second, 0.), "Wrong identity accepted");
    require(sequence->phase() == motion::ImpactPhase::generic && sequence->ticks() == ticks,
            "Rejected identity changed sequence");
    require(sequence->relaunch(id, second, 0.), "Generic relaunch rejected");
    const auto after = sequence->actorPalette();
    require(sequence->phase() == motion::ImpactPhase::falling && after.data && after.id == id &&
                after.count == count && sequence->ticks() == ticks && sequence->fallTicks() == falls &&
                sequence->rollTicks() == rolls && !sequence->pending() && !sequence->contacts(),
            "Relaunch changed clock, identity or contacts");
    double worst = 0;
    for (std::size_t j = 0; j < count; ++j)
        for (int k = 0; k < 16; ++k) {
            const bool position = k >= 12 && k <= 14;
            const double a = snapshot[j].v[k] + (position ? origin[k - 12] : 0.);
            const double b = after.data[j].v[k] + (position ? after.origin[k - 12] : 0.);
            require(std::isfinite(a) && std::isfinite(b), "Nonfinite relaunch palette");
            worst = std::max(worst, std::abs(a - b));
        }
    require(worst == 0., "Generic relaunch discontinuity");
    require(!sequence->relaunch(id, second, 0.) && sequence->phase() == motion::ImpactPhase::falling &&
                sequence->ticks() == ticks && !sequence->contacts(),
            "Duplicate relaunch changed state");
    require(sequence->advance(std::chrono::milliseconds(7), 1, terrain, flat, nullptr) &&
                sequence->ticks() == ticks + 1,
            "Relaunch lost substep fraction");
    unsigned guard = 0;
    while (!sequence->complete() && guard++ < 2200)
        require(sequence->advance(std::chrono::nanoseconds(16666667), 1, terrain, flat, nullptr),
                "Relaunch continuation failed");
    require(sequence->complete() && sequence->actorPalette().id == id, "Relaunch did not finish");
    require(allocation_test::calls == allocations, "Generic relaunch allocated");
    std::cout << "RELAUNCH_GENERIC " << asset.species << " worldDelta=" << worst
              << " ticks=" << sequence->ticks() << '\n';
}
} // namespace wild::animation
