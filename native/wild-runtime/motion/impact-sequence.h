#pragma once
#include "impact-launch.h"
#include "impact-fall.h"
#include "roll-player.h"
#include "../physics/fixed-step.h"
#include <array>
#include <cmath>
#include <chrono>
#include <cstdint>
#include <limits>

namespace wild::motion {
enum class ImpactPhase { empty, falling, rolling, rising, generic, complete, failed };
// Visual test sequence; it does not advance or change game authority.
class ImpactSequence {
    ImpactLaunch launch_;
    ImpactFall fall_;
    RollPlayer roll_;
    physics::FixedStep clock_{};
    ImpactPhase phase_ = ImpactPhase::empty;
    bool generic_ = false;
    double lastHitAt_ = 0;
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
        lastHitAt_ = hit.at;
        id_ = id;
        phase_ = ImpactPhase::falling;
        return true;
    }
    bool reimpulse(std::uint64_t id, const physics::Hit &hit) noexcept {
        if (!id || id != id_ || (phase_ != ImpactPhase::falling && phase_ != ImpactPhase::rolling) ||
            clock_.pending() != 0 || !std::isfinite(hit.at) || hit.at <= lastHitAt_)
            return false;
        const auto &source = phase_ == ImpactPhase::falling ? fall_.bodies() : roll_.session().bodies();
        if (!fall_.reimpulse(source, hit)) {
            // A data rejection keeps the existing view; internal failures clear it.
            if (!fall_.standing().bones)
                return fail();
            return false;
        }
        lastHitAt_ = hit.at;
        phase_ = ImpactPhase::falling;
        return true;
    }
    bool relaunch(std::uint64_t id, const physics::Hit &hit, double heading) noexcept {
        if (!id || id != id_ || (phase_ != ImpactPhase::rising && phase_ != ImpactPhase::generic) ||
            clock_.pending() != 0 || !std::isfinite(hit.at) || hit.at <= lastHitAt_ ||
            !std::isfinite(heading) || !std::isfinite(hit.ground) || !std::isfinite(hit.intensity) ||
            hit.intensity < 0)
            return false;
        for (double v : hit.point)
            if (!std::isfinite(v))
                return false;
        for (double v : hit.direction)
            if (!std::isfinite(v))
                return false;
        const PoseView standing = roll_.view();
        if (!standing.bones)
            return fail();
        // roll_ owns this view independently. Once launch_ is reused the old
        // roll session is no longer stepped; fall_.start copies the pose.
        if (!launch_.prepare(standing, hit, heading) || !fall_.start(standing, launch_))
            return fail();
        lastHitAt_ = hit.at;
        riseTicks_ = 0;
        generic_ = false;
        phase_ = ImpactPhase::falling;
        return true;
    }
    bool advance(std::chrono::nanoseconds dt, unsigned budget, physics::TerrainView terrain,
                 animation::Surface surface, void *context, bool blocked = false,
                 const RiseContacts *contacts = nullptr) noexcept {
        if (phase_ == ImpactPhase::empty || phase_ == ImpactPhase::failed || dt.count() < 0 || !surface)
            return fail();
        if (phase_ == ImpactPhase::complete)
            return true;
        if (!clock_.add(dt))
            return fail();
        bool ok = true;
        clock_.run(budget, [&](std::uint64_t, double) noexcept {
            if (phase_ == ImpactPhase::complete)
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
                if (state == physics::RollState::aligned || state == physics::RollState::timeout) {
                    if (!roll_.beginRise(surface, context)) {
                        ok = false;
                        return false;
                    }
                    generic_ = roll_.generic();
                    if (generic_ != (state == physics::RollState::timeout)) {
                        ok = false;
                        return false;
                    }
                    phase_ = generic_ ? ImpactPhase::generic : ImpactPhase::rising;
                }
                ++rollTicks_;
            } else if (phase_ == ImpactPhase::rising || phase_ == ImpactPhase::generic) {
                if (!roll_.riseStep(surface, context, contacts)) {
                    ok = false;
                    return false;
                }
                if (++riseTicks_ == riseDuration())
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
        if (phase_ == ImpactPhase::complete)
            clock_ = physics::FixedStep{};
        return true;
    }
    // Test a short authority boundary without consuming simulation time.
    unsigned riseDuration() const noexcept { return generic_ ? 114u : 243u; }
    bool retains(std::chrono::nanoseconds dt) const noexcept {
        if (phase_ == ImpactPhase::falling || phase_ == ImpactPhase::rolling)
            return true;
        if (phase_ != ImpactPhase::rising && phase_ != ImpactPhase::generic)
            return false;
        auto future = clock_;
        return future.add(dt) && future.pending() < riseDuration() - riseTicks_;
    }
    std::uint64_t ticks() const noexcept { return ticks_; }
    std::uint64_t pending() const noexcept { return clock_.pending(); }
    bool complete() const noexcept { return phase_ == ImpactPhase::complete; }
    ImpactPhase phase() const noexcept { return phase_; }
    bool generic() const noexcept { return generic_; }
    // Only velocity constraints are applied through this view. The current
    // pose remains valid until the caller consumes the pending fixed step.
    physics::DynamicRig contactRig() noexcept {
        if (pending()) {
            if (phase_ == ImpactPhase::falling)
                return {&fall_.bodies_, &launch_.fitted()};
            if (phase_ == ImpactPhase::rolling)
                return {&roll_.session_.bodies_, &launch_.fitted()};
        }
        return {};
    }
    unsigned fallTicks() const noexcept { return fallTicks_; }
    unsigned rollTicks() const noexcept { return rollTicks_; }
    const physics::ContactResult *contacts() const noexcept {
        return (phase_ == ImpactPhase::rising || phase_ == ImpactPhase::complete) && !generic_
                   ? roll_.contacts()
                   : nullptr;
    }
    // Borrowed until reset or the next launch.
    PoseView completedPose() const noexcept { return complete() ? roll_.view() : PoseView{}; }
    // Borrowed current recovery pose, including a partial authored/generic rise.
    PoseView recoveryPose() const noexcept {
        return phase_ == ImpactPhase::rising || phase_ == ImpactPhase::generic || complete()
                   ? roll_.view() : PoseView{};
    }
    ActorPalette actorPalette() const noexcept {
        if (!id_)
            return {};
        if (phase_ == ImpactPhase::falling)
            return fall_.actorPalette(id_);
        if (phase_ == ImpactPhase::rolling || phase_ == ImpactPhase::rising ||
            phase_ == ImpactPhase::generic || phase_ == ImpactPhase::complete)
            return roll_.actorPalette(id_);
        return {};
    }
    // The displaced pelvis is a candidate for navigation. Sampling it must
    // neither project skin matrices nor require a presentation frame.
    bool projectOrigin(animation::Surface surface, void *context,
                       std::array<double, 3> &origin) const noexcept {
        const auto row = actorPalette();
        if (!row.data)
            return false;
        if (phase_ == ImpactPhase::rising || phase_ == ImpactPhase::generic ||
            phase_ == ImpactPhase::complete) {
            const auto *contact = contacts();
            if (!contact || (contact->shift.x == 0 && contact->shift.z == 0)) {
                origin = row.origin;
                return true;
            }
            if (!surface)
                return false;
            origin = {row.origin[0] + contact->shift.x, 0, row.origin[2] + contact->shift.z};
            if (!std::isfinite(origin[0]) || !std::isfinite(origin[2]))
                return false;
            try {
                origin[1] = surface(context, origin[0], origin[2]);
            } catch (...) {
                return false;
            }
            if (!std::isfinite(origin[1]))
                return false;
        } else {
            if (!surface)
                return false;
            const auto &bodies = phase_ == ImpactPhase::falling ? fall_.bodies() : roll_.session().bodies();
            Transform root{};
            if (!rollRoot(fall_.standing(), launch_.frame(), bodies[0].pose, 0., surface, context, root))
                return false;
            origin = {root.v[0], root.v[1], root.v[2]};
        }
        return true;
    }
    // For publication only. Track the displaced pelvis so visibility and the contact
    // shadow follow the body without changing its world pose or physical origin.
    // Reuse one non-overlapping scratch span across serially published actors.
    ActorPalette project(animation::Surface surface, void *context, JointMatrix *scratch,
                         std::size_t capacity) const noexcept {
        const auto row = actorPalette();
        if (!row.data)
            return row;
        std::array<double, 3> origin{};
        if (!projectOrigin(surface, context, origin))
            return {};
        if ((phase_ == ImpactPhase::rising || phase_ == ImpactPhase::generic || complete()) &&
            origin == row.origin)
            return row;
        if (!scratch || capacity < row.count)
            return {};
        for (std::size_t i = 0; i < row.count; ++i) {
            scratch[i] = row.data[i];
            for (int k = 0; k < 3; ++k) {
                const double value = row.data[i].v[12 + k] + (row.origin[k] - origin[k]);
                if (!std::isfinite(value) || std::abs(value) > std::numeric_limits<float>::max())
                    return {};
                scratch[i].v[12 + k] = static_cast<float>(value);
            }
        }
        return {row.id, origin, scratch, row.count};
    }
    void reset() noexcept {
        clock_ = physics::FixedStep{};
        phase_ = ImpactPhase::empty;
        generic_ = false;
        lastHitAt_ = 0;
        id_ = ticks_ = 0;
        fallTicks_ = rollTicks_ = riseTicks_ = 0;
    }
};
} // namespace wild::motion
