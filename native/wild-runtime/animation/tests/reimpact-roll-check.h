#pragma once
#include "../../motion/impact-sequence.h"
#include "count-new.h"
#include <chrono>
#include <cstring>
#include <iostream>
#include <limits>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline void checkReimpactRoll(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                              const RecoveryClip &recovery, const SupportAsset &samples,
                              const motion::PoseView &pose, const physics::Hit &hit,
                              physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto sequence = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, samples);
    std::vector<motion::JointMatrix> snapshot(asset.rig.jointCount());
    const auto allocations = allocation_test::calls;
    constexpr std::uint64_t id = 71;
    require(sequence->start(id, pose, hit, 0.), "Reimpact start failed");
    unsigned guard = 0;
    while (sequence->phase() == motion::ImpactPhase::falling && guard++ < 1200)
        require(sequence->advance(std::chrono::nanoseconds(16666667), 1, terrain, flat, nullptr),
                "Fall before reimpact failed");
    require(sequence->phase() == motion::ImpactPhase::rolling, "Roll phase absent");
    const unsigned rollStart = sequence->rollTicks();
    while (sequence->rollTicks() < rollStart + 3 && guard++ < 1500)
        require(sequence->advance(std::chrono::nanoseconds(16666667), 1, terrain, flat, nullptr),
                "Roll before reimpact failed");
    require(sequence->phase() == motion::ImpactPhase::rolling && sequence->pending() == 0,
            "Roll ended too soon");
    require(sequence->advance(std::chrono::milliseconds(10), 1, terrain, flat, nullptr) &&
                sequence->pending() == 0,
            "Cannot prepare substep fraction");
    const auto before = sequence->actorPalette();
    require(before.data && before.id == id && before.count == snapshot.size(), "Missing pre-impact palette");
    const auto origin = before.origin;
    std::memcpy(snapshot.data(), before.data, snapshot.size() * sizeof(motion::JointMatrix));
    const auto ticks = sequence->ticks();
    const auto falls = sequence->fallTicks(), rolls = sequence->rollTicks();
    physics::Hit second = hit;
    second.at = hit.at + double(ticks) * .016666667 + .010;
    second.direction = {-.8, .2, .6};
    require(!sequence->reimpulse(id + 1, second), "Wrong identity accepted");
    require(sequence->phase() == motion::ImpactPhase::rolling && sequence->ticks() == ticks &&
                sequence->fallTicks() == falls && sequence->rollTicks() == rolls,
            "Rejected identity changed state");
    require(sequence->reimpulse(id, second), "Roll reimpact rejected");
    auto after = sequence->actorPalette();
    require(sequence->phase() == motion::ImpactPhase::falling && sequence->ticks() == ticks &&
                sequence->fallTicks() == falls && sequence->rollTicks() == rolls &&
                sequence->pending() == 0 && after.id == id && after.data && after.count == snapshot.size() &&
                after.origin == origin &&
                std::memcmp(after.data, snapshot.data(), snapshot.size() * sizeof(motion::JointMatrix)) == 0,
            "Reimpact changed pose or clock");
    require(!sequence->reimpulse(id, second), "Duplicate reimpact accepted");
    after = sequence->actorPalette();
    require(sequence->phase() == motion::ImpactPhase::falling && sequence->ticks() == ticks && after.data &&
                after.id == id && after.origin == origin &&
                std::memcmp(after.data, snapshot.data(), snapshot.size() * sizeof(motion::JointMatrix)) == 0,
            "Duplicate changed state");
    require(sequence->advance(std::chrono::milliseconds(7), 1, terrain, flat, nullptr) &&
                sequence->ticks() == ticks + 1,
            "Reimpact lost substep fraction");
    guard = 0;
    while (!sequence->complete() && guard++ < 2000)
        require(sequence->advance(std::chrono::nanoseconds(16666667), 1, terrain, flat, nullptr),
                "Reimpact continuation failed");
    require(sequence->complete() && sequence->actorPalette().id == id, "Reimpact did not finish");
    require(allocations == allocation_test::calls, "Reimpact allocated after construction");
    std::cout << "REIMPACT_ROLL " << asset.species << " fall=" << sequence->fallTicks()
              << " roll=" << sequence->rollTicks() << " total=" << sequence->ticks() << '\n';
}
} // namespace wild::animation
