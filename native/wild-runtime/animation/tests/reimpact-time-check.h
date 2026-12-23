#pragma once
#include "../../motion/confirmed-impact.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <cstring>
#include <limits>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkReimpactTime(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                              const RecoveryClip &recovery, const SupportAsset &samples,
                              const motion::PoseView &pose, const physics::Hit &hit,
                              physics::TerrainView terrain) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto a = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    auto b = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    const auto allocations = allocation_test::calls;
    const double since = hit.at;
    check(a->start(71, pose, hit, 0., since) && b->start(71, pose, hit, 0., since), "start");
    const double t = since + .1;
    check(a->update(t, 0, terrain, flat, nullptr) && a->sequence().pending() == 6, "debt setup");
    auto next = hit;
    next.at = t;
    next.direction = {.6, .2, -.8};
    check(!a->reimpulse(71, next, t) && a->sequence().ticks() == 0 && a->sequence().pending() == 6,
          "impulse accepted while debt pending");
    check(a->update(t, 6, terrain, flat, nullptr) && !a->sequence().pending(), "debt retry");
    check(b->update(since + .05, 3, terrain, flat, nullptr) && b->update(t, 3, terrain, flat, nullptr),
          "second cadence setup");
    const double fractional = since + .105;
    check(a->update(fractional, 1, terrain, flat, nullptr) &&
              b->update(fractional, 1, terrain, flat, nullptr),
          "fractional update");
    const auto count = a->sequence().ticks();
    const auto falls = a->sequence().fallTicks();
    const auto rolls = a->sequence().rollTicks();
    const auto phase = a->sequence().phase();
    const auto row = a->sequence().actorPalette();
    std::array<motion::JointMatrix, 80> copy{};
    check(row.data && row.count && row.count <= copy.size(), "reference palette");
    const auto rowId = row.id;
    const auto rowCount = row.count;
    const auto origin = row.origin;
    std::memcpy(copy.data(), row.data, row.count * sizeof(motion::JointMatrix));
    auto unchanged = [&] {
        const auto p = a->sequence().actorPalette();
        return a->active() && a->sequence().ticks() == count && a->sequence().fallTicks() == falls &&
               a->sequence().rollTicks() == rolls && a->sequence().phase() == phase &&
               !a->sequence().pending() && p.data && p.id == rowId && p.count == rowCount &&
               p.origin == origin &&
               std::memcmp(p.data, copy.data(), p.count * sizeof(motion::JointMatrix)) == 0;
    };
    next.at = fractional;
    check(!a->reimpulse(72, next, fractional) && unchanged(), "wrong identity changed state");
    check(!a->reimpulse(71, next, t) && unchanged(), "old confirmation changed state");
    check(!a->reimpulse(71, next, std::numeric_limits<double>::quiet_NaN()) && unchanged(),
          "invalid confirmation changed state");
    auto invalid = next;
    invalid.intensity = std::numeric_limits<double>::quiet_NaN();
    check(!a->reimpulse(71, invalid, fractional) && unchanged(), "invalid hit changed state");
    invalid = next;
    invalid.at = hit.at;
    check(!a->reimpulse(71, invalid, fractional) && unchanged(), "old hit changed state");
    invalid = next;
    invalid.at = fractional + .01;
    check(!a->reimpulse(71, invalid, fractional) && unchanged(), "future hit changed state");
    check(a->reimpulse(71, next, fractional) && b->reimpulse(71, next, fractional), "valid second hit");
    check(a->sequence().phase() == motion::ImpactPhase::falling && a->sequence().ticks() == count &&
              a->sequence().fallTicks() == falls && a->sequence().rollTicks() == rolls &&
              !a->sequence().pending(),
          "accepted hit reset accumulated clock");
    check(!a->reimpulse(71, next, fractional), "duplicate hit accepted");
    check(a->update(fractional, 2, terrain, flat, nullptr) && a->sequence().ticks() == count,
          "pause advanced after hit");
    check(a->update(fractional + .012, 2, terrain, flat, nullptr) &&
              b->update(fractional + .012, 2, terrain, flat, nullptr) && a->sequence().ticks() == count + 1 &&
              b->sequence().ticks() == count + 1,
          "fractional tick lost or cadence mismatch");
    check(!a->reimpulse(71, next, fractional + .012), "old impulse replayed in later confirmation");
    const auto x = a->sequence().actorPalette(), y = b->sequence().actorPalette();
    check(x.data && y.data && x.id == y.id && x.count == y.count && x.origin == y.origin &&
              std::memcmp(x.data, y.data, x.count * sizeof(motion::JointMatrix)) == 0,
          "cadence changed reimpulse pose");
    a->release();
    b->release();
    check(!a->active() && !a->sequence().actorPalette().data && a->start(71, pose, hit, 0., since) &&
              a->sequence().ticks() == 0,
          "release or restart failed");
    a->release();
    check(allocation_test::calls == allocations, "reimpact time path allocated");
}
} // namespace wild::animation
