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
inline void checkRelaunchTime(const MotionAsset &asset, const physics::ColliderAsset &colliders,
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
    check(a->start(71, pose, hit, 0., since) && b->start(71, pose, hit, 0., since), "relaunch start");
    double elapsed = since;
    unsigned n = 0;
    auto advance = [&](double t) {
        check(a->update(t, 2, terrain, flat, nullptr) && b->update(t, 2, terrain, flat, nullptr),
              "relaunch advance");
    };
    while (a->sequence().phase() != motion::ImpactPhase::rising && n < 1500) {
        check(!a->sequence().complete() && a->sequence().phase() != motion::ImpactPhase::failed &&
                  !a->sequence().generic(),
              "normal rise not reached");
        elapsed += 1. / 60.;
        advance(elapsed);
        ++n;
    }
    check(a->sequence().phase() == motion::ImpactPhase::rising, "normal rise timeout");
    for (unsigned i = 0; i < 121; ++i) {
        elapsed += 1. / 60.;
        advance(elapsed);
        check(a->sequence().phase() == motion::ImpactPhase::rising, "rise ended before midpoint");
    }
    elapsed += .05;
    check(a->update(elapsed, 0, terrain, flat, nullptr) && a->sequence().pending() >= 3 &&
              b->update(elapsed, 4, terrain, flat, nullptr),
          "relaunch debt setup");
    auto debtHit = hit;
    debtHit.at = elapsed;
    check(!a->relaunch(71, debtHit, elapsed, 0.), "relaunch accepted pending debt");
    check(a->update(elapsed, 4, terrain, flat, nullptr) && !a->sequence().pending(), "relaunch debt drain");
    elapsed += .005;
    advance(elapsed);
    check(!a->sequence().pending() && !b->sequence().pending(), "midpoint debt");
    const auto beforeTicks = a->sequence().ticks();
    const auto beforeFall = a->sequence().fallTicks();
    const auto beforeRoll = a->sequence().rollTicks();
    const auto beforePhase = a->sequence().phase();
    const auto old = a->sequence().actorPalette();
    std::array<motion::JointMatrix, 80> matrices{};
    check(old.data && old.count && old.count <= matrices.size(), "midpoint palette");
    const auto id = old.id;
    const auto count = old.count;
    const auto origin = old.origin;
    std::memcpy(matrices.data(), old.data, count * sizeof(motion::JointMatrix));
    auto unchanged = [&] {
        const auto p = a->sequence().actorPalette();
        return a->active() && a->sequence().ticks() == beforeTicks &&
               a->sequence().fallTicks() == beforeFall && a->sequence().rollTicks() == beforeRoll &&
               a->sequence().phase() == beforePhase && !a->sequence().pending() && p.data && p.id == id &&
               p.count == count && p.origin == origin &&
               std::memcmp(p.data, matrices.data(), count * sizeof(motion::JointMatrix)) == 0;
    };
    auto next = hit;
    next.at = elapsed;
    next.direction = {.6, .2, -.8};
    check(!a->relaunch(72, next, elapsed, 0.) && unchanged(), "wrong identity mutated state");
    check(!a->relaunch(71, next, elapsed - .01, 0.) && unchanged(), "wrong clock mutated state");
    check(!a->relaunch(71, next, elapsed, std::numeric_limits<double>::quiet_NaN()) && unchanged(),
          "invalid heading mutated state");
    auto invalid = next;
    invalid.direction[2] = std::numeric_limits<double>::quiet_NaN();
    check(!a->relaunch(71, invalid, elapsed, 0.) && unchanged(), "invalid direction mutated pose");
    auto stale = next;
    stale.at = hit.at;
    check(!a->relaunch(71, stale, elapsed, 0.) && unchanged(), "old hit mutated state");
    check(a->relaunch(71, next, elapsed, 0.) && b->relaunch(71, next, elapsed, 0.), "valid relaunch");
    const auto launched = a->sequence().actorPalette();
    check(a->sequence().phase() == motion::ImpactPhase::falling && a->sequence().ticks() == beforeTicks &&
              a->sequence().fallTicks() == beforeFall && a->sequence().rollTicks() == beforeRoll &&
              launched.data && launched.count == count && launched.origin == origin &&
              std::memcmp(launched.data, matrices.data(), count * sizeof(motion::JointMatrix)) == 0,
          "relaunch changed pose or accumulated clock");
    check(!a->relaunch(71, next, elapsed, 0.) && !a->reimpulse(71, next, elapsed), "duplicate hit accepted");
    advance(elapsed);
    check(a->sequence().ticks() == beforeTicks, "paused relaunch advanced");
    elapsed += .012;
    advance(elapsed);
    check(a->sequence().ticks() == b->sequence().ticks() && a->sequence().ticks() >= beforeTicks + 1,
          "fractional remainder lost");
    n = 0;
    while (!a->sequence().complete() && n < 2000) {
        elapsed += 1. / 60.;
        advance(elapsed);
        const auto x = a->sequence().actorPalette(), y = b->sequence().actorPalette();
        check(x.data && y.data && x.id == y.id && x.count == y.count && x.origin == y.origin &&
                  std::memcmp(x.data, y.data, x.count * sizeof(motion::JointMatrix)) == 0 &&
                  a->sequence().phase() == b->sequence().phase(),
              "relaunch diverged from control");
        ++n;
    }
    check(a->sequence().complete() && b->sequence().complete(), "relaunch did not finish");
    a->release();
    b->release();
    check(!a->active() && !a->sequence().actorPalette().data && a->start(71, pose, hit, 0., since),
          "release and restart");
    a->release();
    check(allocation_test::calls == allocations, "relaunch path allocated");
}
} // namespace wild::animation
