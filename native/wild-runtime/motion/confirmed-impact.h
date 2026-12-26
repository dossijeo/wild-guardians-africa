#pragma once
#include "impact-sequence.h"
#include <chrono>
#include <cmath>
#include <cstdint>
#include <string_view>

namespace wild::motion {
// Visual diagnostics follow confirmed absolute time; no wall clock is sampled.
class ConfirmedImpact {
    ImpactSequence sequence_;
    std::string_view species_;
    double since_ = 0, lastElapsed_ = 0, lastHitConfirmation_ = 0;
    std::int64_t elapsedNs_ = 0;
    bool active_ = false;
    bool invalidate() noexcept {
        release();
        return false;
    }

    // The cue and confirmation can come from different clocks. Compare
    // confirmation with update exactly, allowing roundoff only for the cue.
    bool accepts(const physics::Hit &hit, double confirmedAt) const noexcept {
        return active_ && std::isfinite(confirmedAt) && confirmedAt == lastElapsed_ &&
               confirmedAt > lastHitConfirmation_ && hit.at > lastHitConfirmation_ &&
               hit.at <= confirmedAt + 1e-8;
    }
    bool confirm(bool accepted, double confirmedAt) noexcept {
        if (!accepted) {
            if (sequence_.phase() == ImpactPhase::failed)
                return invalidate();
            return false;
        }
        lastHitConfirmation_ = confirmedAt;
        return true;
    }

  public:
    ConfirmedImpact(const animation::MotionAsset &asset, const physics::ColliderAsset &collider,
                    const animation::RecoveryClip &clip, const animation::SupportAsset &recovery)
        : sequence_(asset, collider, clip, recovery), species_(asset.species) {}
    std::string_view species() const noexcept { return species_; }
    ConfirmedImpact(const ConfirmedImpact &) = delete;
    ConfirmedImpact &operator=(const ConfirmedImpact &) = delete;
    bool start(std::uint64_t id, const PoseView &standing, const physics::Hit &hit, double heading,
               double since) noexcept {
        if (active_)
            return false; // Do not replace an impact that still owns its pose.
        sequence_.reset();
        if (!id || !std::isfinite(since) || since < 0 || !std::isfinite(heading) ||
            !sequence_.start(id, standing, hit, heading))
            return invalidate();
        since_ = lastElapsed_ = lastHitConfirmation_ = since;
        elapsedNs_ = 0;
        active_ = true;
        return true;
    }
    bool update(double elapsed, unsigned budget, physics::TerrainView terrain, animation::Surface surface,
                void *context) noexcept {
        if (!active_)
            return false;
        if (!std::isfinite(elapsed) || elapsed < since_ || elapsed < lastElapsed_ || !surface)
            return invalidate();
        const long double ns =
            (static_cast<long double>(elapsed) - static_cast<long double>(since_)) * 1000000000.0L;
        const auto rounded = std::round(ns);
        if (!std::isfinite(rounded) || rounded < 0 || rounded >= 0x1p63L)
            return invalidate();
        const auto absolute = static_cast<std::int64_t>(rounded);
        if (absolute < elapsedNs_)
            return invalidate();
        const auto delta = std::chrono::nanoseconds(absolute - elapsedNs_);
        if (!sequence_.advance(delta, budget, terrain, surface, context))
            return invalidate();
        elapsedNs_ = absolute;
        lastElapsed_ = elapsed;
        return true;
    }
    // Match update's rounding at the same absolute campaign timestamp.
    int retainsThrough(double dt) const noexcept {
        if (!active_ || !std::isfinite(dt) || dt < 0 || dt > .5)
            return -1;
        const long double ns = std::round((static_cast<long double>(lastElapsed_ + dt) -
                                           static_cast<long double>(since_)) * 1000000000.0L);
        if (!std::isfinite(ns) || ns < elapsedNs_ || ns >= 0x1p63L)
            return -1;
        return sequence_.retains(std::chrono::nanoseconds(static_cast<std::int64_t>(ns) - elapsedNs_));
    }
    bool reimpulse(std::uint64_t id, const physics::Hit &hit, double confirmedAt) noexcept {
        return accepts(hit, confirmedAt) && confirm(sequence_.reimpulse(id, hit), confirmedAt);
    }
    bool relaunch(std::uint64_t id, const physics::Hit &hit, double confirmedAt, double heading) noexcept {
        return accepts(hit, confirmedAt) && confirm(sequence_.relaunch(id, hit, heading), confirmedAt);
    }
    void release() noexcept {
        sequence_.reset();
        active_ = false;
        since_ = lastElapsed_ = lastHitConfirmation_ = 0;
        elapsedNs_ = 0;
    }
    double confirmedAt() const noexcept { return lastElapsed_; }
    bool active() const noexcept { return active_; }
    physics::DynamicRig contactRig() noexcept { return active_ ? sequence_.contactRig() : physics::DynamicRig{}; }
    const ImpactSequence &sequence() const noexcept { return sequence_; }
};
} // namespace wild::motion
