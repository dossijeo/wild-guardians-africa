#pragma once
#include "impact-launch.h"
#include "knockdown-time.h"
#include "recovery-instance.h"
#include "../physics/fixed-step.h"
#include <algorithm>
#include <chrono>
#include <cstdint>

namespace wild::motion {
// The caller chooses the fall duration. The campaign shares its deadline
// with the headless authority through knockdown-time.h.
// This object owns the fitted launch borrowed by RecoveryInstance.
class ImpactCycle {
    ImpactLaunch launch_;
    RecoveryInstance recovery_;
    physics::FixedStep clock_{};
    std::uint64_t id_ = 0, ticks_ = 0;
    unsigned fallTicks_ = 0;
    enum class State { empty, running, complete, failed };
    State state_ = State::empty;
    // A failed terrain step can already have changed the bodies. Restart before exposing any more poses.
    bool fail() noexcept {
        state_ = State::failed;
        return false;
    }

  public:
    ImpactCycle(const animation::MotionAsset &asset, const physics::ColliderAsset &collider,
                const animation::RecoveryClip &clip, const animation::SupportAsset &recovery)
        : launch_(asset, collider), recovery_(asset, launch_.links(), clip, recovery) {}
    ImpactCycle(const ImpactCycle &) = delete;
    ImpactCycle &operator=(const ImpactCycle &) = delete;
    bool start(std::uint64_t id, const PoseView &pose, const physics::Hit &hit, double heading,
               unsigned fallTicks = knockdown::fallTicks) noexcept {
        reset();
        if (!id || !fallTicks || !launch_.prepare(pose, hit, heading) ||
            !recovery_.start(pose, launch_.frame(), launch_.fitted()))
            return fail();
        id_ = id;
        fallTicks_ = fallTicks;
        state_ = State::running;
        return true;
    }
    bool advance(std::chrono::nanoseconds dt, unsigned budget, physics::TerrainView terrain,
                 animation::Surface surface, void *context) noexcept {
        if (state_ == State::empty || state_ == State::failed || dt.count() < 0 || !surface)
            return fail();
        if (complete())
            return true;
        if (!clock_.add(dt))
            return fail();
        const std::uint64_t end = std::uint64_t(fallTicks_) + knockdown::riseTicks;
        const auto limit = static_cast<unsigned>(std::min<std::uint64_t>(budget, end - ticks_));
        const auto finalTick = ticks_ + std::min<std::uint64_t>(clock_.pending(), limit);
        unsigned riseSteps = 0;
        bool ok = true;
        clock_.run(limit, [&](std::uint64_t, double) noexcept {
            if (ticks_ < fallTicks_) {
                // At high speed or after restoring a save, integrate every
                // body step but skin only the pose that can be displayed.
                if (!recovery_.fallStep([&](physics::Bodies &bodies) {
                        return launch_.terrainStep(bodies, terrain, {0, -9.81, 0});
                    }, ticks_ + 1 == finalTick)) {
                    ok = false;
                    return false;
                }
                if (ticks_ + 1 == fallTicks_ && !recovery_.beginRise(surface, context)) {
                    ok = false;
                    return false;
                }
            } else {
                ++riseSteps;
                if (ticks_ + 1 == finalTick &&
                    !recovery_.riseStep(surface, context, nullptr, riseSteps, animation::RecoveryEntry::brace)) {
                    ok = false;
                    return false;
                }
            }
            ++ticks_;
            return true;
        });
        if (!ok)
            return fail();
        if (ticks_ == end) {
            state_ = State::complete;
            clock_ = physics::FixedStep{};
        }
        return true;
    }
    auto contactShift() const noexcept { return recovery_.contactShift(); }
    const physics::FallRest &rest() const noexcept { return recovery_.rest(); }
    std::uint64_t ticks() const noexcept { return ticks_; }
    std::uint64_t pending() const noexcept { return clock_.pending(); }
    bool complete() const noexcept { return state_ == State::complete; }
    ActorPalette actorPalette() const noexcept {
        return (state_ == State::running || complete()) ? recovery_.actorPalette(id_) : ActorPalette{};
    }
    void reset() noexcept {
        recovery_.reset();
        clock_ = physics::FixedStep{};
        id_ = 0;
        ticks_ = 0;
        fallTicks_ = 0;
        state_ = State::empty;
    }
};
} // namespace wild::motion
