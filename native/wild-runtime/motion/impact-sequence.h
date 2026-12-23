#pragma once
#include "impact-launch.h"
#include "impact-fall.h"
#include "roll-player.h"
#include "../physics/fixed-step.h"
#include <chrono>
#include <cstdint>
#include <limits>

namespace wild::motion {
enum class ImpactPhase { empty, falling, rolling, rising, complete, timeout, failed };
// Visual test sequence; it does not advance or change game authority.
class ImpactSequence {
    ImpactLaunch launch_;
    ImpactFall fall_;
    RollPlayer roll_;
    physics::FixedStep clock_{};
    ImpactPhase phase_ = ImpactPhase::empty;
    std::uint64_t id_ = 0, ticks_ = 0;
    unsigned fallTicks_ = 0, rollTicks_ = 0, riseTicks_ = 0;
    bool fail() noexcept {
        phase_ = ImpactPhase::failed;
        return false;
    }

  public:
    ImpactSequence(const animation::MotionAsset &asset, const physics::ColliderAsset &collider,
                   const animation::RecoveryClip &clip, const animation::SupportAsset &recovery)
        : launch_(asset, collider), fall_(asset, launch_.links(), clip),
          roll_(asset, clip, recovery, launch_.links()) {}
    ImpactSequence(const ImpactSequence &) = delete;
    ImpactSequence &operator=(const ImpactSequence &) = delete;
    bool start(std::uint64_t id, const PoseView &standing, const physics::Hit &hit, double heading) noexcept {
        reset();
        if (!id || !launch_.prepare(standing, hit, heading) || !fall_.start(standing, launch_))
            return fail();
        id_ = id;
        phase_ = ImpactPhase::falling;
        return true;
    }
    bool advance(std::chrono::nanoseconds dt, unsigned budget, physics::TerrainView terrain,
                 animation::Surface surface, void *context, bool blocked = false) noexcept {
        if (phase_ == ImpactPhase::empty || phase_ == ImpactPhase::failed || dt.count() < 0 || !surface)
            return fail();
        if (phase_ == ImpactPhase::complete || phase_ == ImpactPhase::timeout)
            return true;
        if (!clock_.add(dt))
            return fail();
        bool ok = true;
        clock_.run(budget, [&](std::uint64_t, double) noexcept {
            if (phase_ == ImpactPhase::complete || phase_ == ImpactPhase::timeout)
                return false;
            if (ticks_ == std::numeric_limits<std::uint64_t>::max()) {
                ok = false;
                return false;
            }
            if (phase_ == ImpactPhase::falling) {
                if (fallTicks_ == std::numeric_limits<unsigned>::max() || !fall_.step(terrain)) {
                    ok = false;
                    return false;
                }
                if (fall_.rest().reason() != physics::RollReason::none) {
                    if (!roll_.start(fall_.standing(), launch_, fall_.bodies())) {
                        ok = false;
                        return false;
                    }
                    phase_ = ImpactPhase::rolling;
                }
                ++fallTicks_;
            } else if (phase_ == ImpactPhase::rolling) {
                if (rollTicks_ == std::numeric_limits<unsigned>::max() || !roll_.step(terrain, blocked)) {
                    ok = false;
                    return false;
                }
                const auto state = roll_.session().drive().clock().state();
                if (state == physics::RollState::aligned) {
                    if (!roll_.beginRise(surface, context)) {
                        ok = false;
                        return false;
                    }
                    phase_ = ImpactPhase::rising;
                } else if (state == physics::RollState::timeout)
                    phase_ = ImpactPhase::timeout;
                ++rollTicks_;
            } else if (phase_ == ImpactPhase::rising) {
                if (!roll_.riseStep(surface, context)) {
                    ok = false;
                    return false;
                }
                if (++riseTicks_ == 243)
                    phase_ = ImpactPhase::complete;
            } else {
                ok = false;
                return false;
            }
            ++ticks_;
            return true;
        });
        if (!ok)
            return fail();
        if (phase_ == ImpactPhase::complete || phase_ == ImpactPhase::timeout)
            clock_ = physics::FixedStep{};
        return true;
    }
    std::uint64_t ticks() const noexcept { return ticks_; }
    std::uint64_t pending() const noexcept { return clock_.pending(); }
    bool complete() const noexcept { return phase_ == ImpactPhase::complete; }
    ImpactPhase phase() const noexcept { return phase_; }
    unsigned fallTicks() const noexcept { return fallTicks_; }
    unsigned rollTicks() const noexcept { return rollTicks_; }
    ActorPalette actorPalette() const noexcept {
        if (!id_)
            return {};
        if (phase_ == ImpactPhase::falling)
            return fall_.actorPalette(id_);
        if (phase_ == ImpactPhase::rolling || phase_ == ImpactPhase::rising ||
            phase_ == ImpactPhase::complete || phase_ == ImpactPhase::timeout)
            return roll_.actorPalette(id_);
        return {};
    }
    void reset() noexcept {
        clock_ = physics::FixedStep{};
        phase_ = ImpactPhase::empty;
        id_ = ticks_ = 0;
        fallTicks_ = rollTicks_ = riseTicks_ = 0;
    }
};
} // namespace wild::motion
