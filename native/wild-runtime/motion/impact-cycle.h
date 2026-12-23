#pragma once
#include "impact-launch.h"
#include "recovery-instance.h"
#include "../physics/fixed-step.h"
#include <algorithm>
#include <chrono>
#include <cstdint>

namespace wild::motion {
// Visual test cycle: fallTicks is chosen by the caller, not a game rule.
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
               unsigned fallTicks = 150) noexcept {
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
        const std::uint64_t end = std::uint64_t(fallTicks_) + 243;
        const auto limit = static_cast<unsigned>(std::min<std::uint64_t>(budget, end - ticks_));
        bool ok = true;
        clock_.run(limit, [&](std::uint64_t, double) noexcept {
            if (ticks_ < fallTicks_) {
                if (!recovery_.fallStep(terrain)) {
                    ok = false;
                    return false;
                }
                if (ticks_ + 1 == fallTicks_ && !recovery_.beginRise(surface, context)) {
                    ok = false;
                    return false;
                }
            } else if (!recovery_.riseStep(surface, context)) {
                ok = false;
                return false;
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
