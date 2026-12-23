#pragma once
#include "../../motion/confirmed-impact.h"
#include "count-new.h"
#include <cmath>
#include <limits>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkConfirmedImpact(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                                 const RecoveryClip &recovery, const SupportAsset &samples,
                                 const motion::PoseView &pose, const physics::Hit &hit,
                                 physics::TerrainView terrain) {
    auto require = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto owner = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    const auto allocations = allocation_test::calls;
    const double since = hit.at;
    require(!owner->active(), "owner unexpectedly active");
    require(!owner->start(0, pose, hit, 0., since) && !owner->sequence().actorPalette().data,
            "zero identity accepted");
    require(owner->start(71, pose, hit, 0., since) && owner->active(), "owner start failed");
    require(owner->sequence().ticks() == 0 && owner->sequence().actorPalette().data, "initial pose missing");
    require(owner->update(since, 4, terrain, flat, nullptr) && owner->sequence().ticks() == 0,
            "paused clock advanced");
    require(owner->update(since + 1., 0, terrain, flat, nullptr) && owner->sequence().ticks() == 0 &&
                owner->sequence().pending() == 60,
            "absolute clock did not retain debt");
    require(owner->update(since + 1., 60, terrain, flat, nullptr) && owner->sequence().ticks() == 60 &&
                owner->sequence().pending() == 0,
            "debt not consumed while paused");
    require(!owner->start(72, pose, hit, 0., since) && owner->sequence().actorPalette().id == 71 &&
                owner->sequence().ticks() == 60,
            "Active owner replaced");
    const auto pausedTicks = owner->sequence().ticks();
    require(owner->update(since + 1., 10, terrain, flat, nullptr) && owner->sequence().ticks() == pausedTicks,
            "same absolute time advanced twice");
    double elapsed = since + 1.;
    unsigned iterations = 0;
    while (!owner->sequence().complete() && iterations < 2000) {
        elapsed += 1. / 60.;
        require(owner->update(elapsed, 2, terrain, flat, nullptr), "confirmed update failed");
        require(owner->sequence().actorPalette().data, "running pose missing");
        ++iterations;
    }
    require(owner->sequence().complete() && owner->active(), "owner did not retain completed presentation");
    const auto completedTicks = owner->sequence().ticks();
    const auto completed = owner->sequence().actorPalette();
    require(completed.id == 71 && completed.data && completed.count, "completed pose missing");
    require(owner->update(elapsed + 2., 120, terrain, flat, nullptr) && owner->active() &&
                owner->sequence().ticks() == completedTicks && owner->sequence().actorPalette().data,
            "completed owner not retained");
    owner->release();
    require(!owner->active() && !owner->sequence().actorPalette().data, "release retained pose");
    require(owner->start(71, pose, hit, 0., since) && owner->sequence().ticks() == 0, "restart failed");
    require(!owner->update(std::numeric_limits<double>::quiet_NaN(), 1, terrain, flat, nullptr) &&
                !owner->sequence().actorPalette().data,
            "invalid time retained stale pose");
    require(owner->start(71, pose, hit, 0., since), "restart after invalid time failed");
    require(owner->update(since + .2, 1, terrain, flat, nullptr), "advance before regression failed");
    require(!owner->update(since + .1, 1, terrain, flat, nullptr) && !owner->sequence().actorPalette().data,
            "backwards clock retained stale pose");
    require(owner->start(71, pose, hit, 0., since), "restart after backwards clock failed");
    require(!owner->update(std::numeric_limits<double>::max(), 1, terrain, flat, nullptr) &&
                !owner->active() && !owner->sequence().actorPalette().data,
            "overflow retained stale pose");
    require(owner->start(71, pose, hit, 0., since), "restart after overflow failed");
    require(!owner->update(since + .1, 4, {}, flat, nullptr) && !owner->sequence().actorPalette().data,
            "invalid terrain retained stale pose");
    owner->release();
    require(!owner->active() && !owner->sequence().actorPalette().data, "final release failed");
    require(allocation_test::calls == allocations, "confirmed impact update allocated");
}
} // namespace wild::animation
