#pragma once
#include "fall-recovery.h"
#include "knockdown-time.h"
#include "rise-grounding.h"
#include "../physics/fall-rest.h"
#include <vector>

namespace wild::motion {
// Assets and the active fitted launch outlive the instance. Published views are
// invalidated by the next operation, including a failed operation.
class RecoveryInstance {
  public:
    RecoveryInstance(const animation::MotionAsset &asset, const physics::Links &links,
                     const animation::RecoveryClip &clip, const animation::SupportAsset &recovery)
        : rig_(asset.rig), player_(asset, links, clip), ground_(asset, clip, recovery),
          matrices_(rig_.nodeCount()), palette_(rig_.jointCount()) {}
    RecoveryInstance(const RecoveryInstance &) = delete;
    RecoveryInstance &operator=(const RecoveryInstance &) = delete;

    bool start(const PoseView &standing, const physics::BodyFrame &frame,
               const physics::FittedLaunch &fitted) noexcept {
        reset();
        if (!physics::startFall(fitted, bodies_) || !player_.bind(standing, frame))
            return fail();
        const auto pose = player_.view();
        if (!evaluate(pose))
            return fail();
        const auto &hip = matrices_[ground_.hipNode()].v;
        standingHip_ = {hip[12], hip[14]};
        fitted_ = &fitted;
        state_ = State::falling;
        view_ = pose;
        return true;
    }
    bool fallStep(physics::TerrainView terrain) noexcept {
        return fallStep([&](physics::Bodies &bodies) {
            return physics::terrainStep(bodies, *fitted_, terrain, {0, -9.81, 0});
        }, true);
    }
    template<class Step> bool fallStep(Step integrate, bool publish) noexcept {
        view_ = {};
        if (state_ != State::falling || !fitted_)
            return false;
        if (!integrate(bodies_) || !rest_.step(bodies_))
            return fail();
        if (!publish) return true;
        if (!player_.follow(bodies_) || !evaluate(player_.view())) return fail();
        view_ = player_.view();
        return true;
    }
    bool beginRise(animation::Surface surface, void *context) noexcept {
        view_ = {};
        if (state_ == State::risePending)
            return beginGround(surface, context);
        if (state_ != State::falling || !surface)
            return false;
        if (!player_.beginRise(bodies_))
            return fail();
        state_ = State::risePending;
        return beginGround(surface, context);
    }
    bool riseStep(animation::Surface surface, void *context,
                  const RiseContacts *contacts = nullptr, unsigned steps = 1,
                  animation::RecoveryEntry path = animation::RecoveryEntry::authored) noexcept {
        view_ = {};
        // Retry a failed initial sample with beginRise(), never consume a tick for age zero.
        if (state_ != State::rising || !surface || !steps || steps > knockdown::riseTicks - unsigned(tick_) ||
            (contacts && steps != 1))
            return false;
        const int next = tick_ + int(steps);
        const double age = double(next) / physics::FixedStep::hz;
        if (!player_.sampleRise(age, path) ||
            !ground_.sample(player_.view(), age, surface, context, contacts))
            return false;
        tick_ = next;
        view_ = ground_.view();
        return true;
    }
    const physics::ContactResult *contacts() const noexcept {
        return view_.bones && state_ == State::rising ? ground_.contacts() : nullptr;
    }
    // World-space XZ relative to the standing pose, using the exact
    // matrices already evaluated for skinning, including terrain correction.
    std::array<float, 2> contactShift() const noexcept {
        if (!view_.bones) return {};
        const auto &hip = (state_ == State::rising ? ground_.hipMatrix() : matrices_[ground_.hipNode()]).v;
        return {float(hip[12] - standingHip_[0]), float(hip[14] - standingHip_[1])};
    }
    const physics::FallRest &rest() const noexcept { return rest_; }
    PoseView view() const noexcept { return view_; }
    const JointMatrix *palette() const noexcept {
        if (!view_.bones)
            return nullptr;
        return state_ == State::rising ? ground_.palette() : palette_.data();
    }
    // Borrowed matrices remain valid only until the next operation or reset.
    ActorPalette actorPalette(std::uint64_t id) const noexcept {
        const auto *data = palette();
        if (!id || !view_.bones || !data || !rig_.jointCount())
            return {};
        return {id, {view_.root.v[0], view_.root.v[1], view_.root.v[2]}, data, rig_.jointCount()};
    }
    void reset() noexcept {
        rest_.reset();
        player_.reset();
        ground_.reset();
        fitted_ = nullptr;
        view_ = {};
        tick_ = 0;
        state_ = State::empty;
    }

  private:
    enum class State { empty, falling, risePending, rising, failed };
    bool fail() noexcept {
        state_ = State::failed;
        view_ = {};
        return false;
    }
    bool evaluate(const PoseView &pose) noexcept {
        return rig_.evaluate(pose, matrices_.data(), matrices_.size(), palette_.data(), palette_.size());
    }
    bool beginGround(animation::Surface surface, void *context) noexcept {
        if (!surface || !ground_.sample(player_.view(), 0, surface, context))
            return false;
        tick_ = 0;
        state_ = State::rising;
        view_ = ground_.view();
        return true;
    }
    const animation::Rig &rig_;
    FallRecovery player_;
    RiseGrounding ground_;
    std::vector<Matrix> matrices_;
    std::vector<JointMatrix> palette_;
    physics::Bodies bodies_{};
    physics::FallRest rest_{};
    const physics::FittedLaunch *fitted_ = nullptr;
    PoseView view_{};
    std::array<double, 2> standingHip_{};
    int tick_ = 0;
    State state_ = State::empty;
};
} // namespace wild::motion
