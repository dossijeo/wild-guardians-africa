#pragma once
#include "../physics/fall.h"
#include "../physics/body-binding.h"
#include "../animation/recovery.h"
#include <stdexcept>
#include <vector>

namespace wild::motion {
// The asset and clip must outlive the player. A view is invalidated by the next state change.
class FallRecovery {
  public:
    FallRecovery(const animation::MotionAsset &asset, const physics::Links &links,
                 const animation::RecoveryClip &clip)
        : binding_(asset, links), clip_(clip), output_(asset.rig.boneCount()) {
        if (clip.species != asset.species || clip.bones != output_.size())
            throw std::invalid_argument("Recovery asset mismatch");
    }
    FallRecovery(const FallRecovery &) = delete;
    FallRecovery &operator=(const FallRecovery &) = delete;

    bool bind(const PoseView &standing, const physics::BodyFrame &frame) noexcept {
        view_ = {};
        if (!binding_.bind(standing, frame))
            return false;
        root_ = standing.root;
        model_ = standing.model;
        state_ = State::bound;
        view_ = standingView();
        return true;
    }
    bool follow(const physics::Bodies &bodies) noexcept {
        view_ = {};
        if (state_ != State::bound && state_ != State::falling)
            return false;
        physics::BodySnapshot snapshot{};
        if (!physics::fallSnapshot(bodies, snapshot) || !binding_.apply(standingView(), snapshot))
            return false;
        const auto result = binding_.view();
        if (!result.bones || result.count != output_.size())
            return false;
        state_ = State::falling;
        view_ = result;
        return true;
    }
    bool beginRise(const physics::Bodies &bodies) noexcept {
        view_ = {};
        if (state_ != State::bound && state_ != State::falling)
            return false;
        // Once rising, follow() cannot overwrite the binding's final pose.
        if (!follow(bodies))
            return false;
        state_ = State::rising;
        if (!sampleRise(0)) {
            state_ = State::falling;
            return false;
        }
        return true;
    }
    bool sampleRise(double age, animation::RecoveryEntry path = animation::RecoveryEntry::authored) noexcept {
        view_ = {};
        if (state_ != State::rising)
            return false;
        if (!animation::sampleRecovery(clip_, age, binding_.boundBones(), binding_.view().bones,
                                       output_.data(), output_.size(), path))
            return false;
        view_ = {root_, model_, output_.data(), output_.size()};
        return true;
    }
    PoseView view() const noexcept { return view_; }
    void reset() noexcept {
        state_ = State::empty;
        view_ = {};
    }

  private:
    enum class State { empty, bound, falling, rising };
    PoseView standingView() const noexcept { return {root_, model_, binding_.boundBones(), output_.size()}; }
    physics::BodyBinding binding_;
    const animation::RecoveryClip &clip_;
    std::vector<Transform> output_;
    Transform root_{}, model_{};
    PoseView view_{};
    State state_ = State::empty;
};
} // namespace wild::motion
