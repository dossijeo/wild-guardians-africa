#pragma once
#include "brace-pose.h"
#include "brace-goals.h"
#include "brace-ground.h"
#include "limb-ik.h"
#include "palette-exchange.h"
#include <algorithm>
#include <array>
#include <cstdint>
#include <vector>

namespace wild::motion {
// Assets outlive this workspace. Returned views expire at the next operation.
class GenericRise {
  public:
    GenericRise(const animation::MotionAsset &asset, const physics::Links &links,
                const animation::SupportAsset &recovery)
        : rig_(asset.rig), brace_(asset, links), goals_(asset, recovery), ik_(asset),
          ground_(asset, recovery), bones_(rig_.boneCount()) {}
    GenericRise(const GenericRise &) = delete;
    GenericRise &operator=(const GenericRise &) = delete;
    bool start(const PoseView &standing, const PoseView &fallen, animation::Surface surface,
               void *context) noexcept {
        active_ = false;
        ticks_ = 0;
        view_ = {};
        if (!surface || !brace_.bind(standing, fallen) || !goals_.bind(standing, fallen, surface, context))
            return false;
        active_ = true;
        if (!sample(0, surface, context)) {
            active_ = false;
            return false;
        }
        return true;
    }
    bool step(animation::Surface surface, void *context) noexcept {
        view_ = {};
        if (!active_ || !surface || ticks_ >= 114)
            return false;
        const unsigned next = ticks_ + 1;
        if (!sample(next, surface, context))
            return false;
        ticks_ = next;
        return true;
    }
    PoseView view() const noexcept { return view_; }
    ActorPalette actorPalette(std::uint64_t id) const noexcept {
        const auto *p = view_.bones ? ground_.palette() : nullptr;
        if (!id || !p || !rig_.jointCount())
            return {};
        return {id, {view_.root.v[0], view_.root.v[1], view_.root.v[2]}, p, rig_.jointCount()};
    }
    unsigned ticks() const noexcept { return ticks_; }
    bool complete() const noexcept { return active_ && ticks_ == 114; }

  private:
    bool sample(unsigned tick, animation::Surface surface, void *context) noexcept {
        view_ = {};
        const double seconds = double(tick) / 60.0;
        const auto base = brace_.sample(seconds);
        if (!base.bones || base.count != bones_.size())
            return false;
        std::copy_n(base.bones, base.count, bones_.data());
        std::array<LimbGoal, 4> requests{};
        if (!goals_.sample(seconds, requests))
            return false;
        for (const auto &goal : requests) {
            if (goal.weight == 0)
                continue;
            if (!ik_.solve(base.root, base.model, bones_.data(), bones_.size(), goal))
                return false;
        }
        if (!ground_.apply(base.root, base.model, bones_.data(), bones_.size(), surface, context) ||
            !ground_.palette())
            return false;
        view_ = {base.root, base.model, bones_.data(), bones_.size()};
        return true;
    }
    const animation::Rig &rig_;
    BracePose brace_;
    BraceGoals goals_;
    LimbIK ik_;
    BraceGround ground_;
    std::vector<Transform> bones_;
    PoseView view_{};
    unsigned ticks_ = 0;
    bool active_ = false;
};
} // namespace wild::motion
