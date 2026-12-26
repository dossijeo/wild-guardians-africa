#pragma once
#include "roll-session.h"
#include "roll-root.h"
#include "fall-recovery.h"
#include "rise-grounding.h"
#include "generic-rise.h"
#include <algorithm>
#include <vector>

namespace wild::motion {
// The ImpactLaunch supplied at start must remain unchanged until this player ends.
class RollPlayer {
    friend class ImpactSequence;
    const animation::Rig &rig_;
    RollSession session_;
    FallRecovery recovery_;
    RiseGrounding ground_;
    GenericRise genericRise_;
    std::vector<Transform> standing_;
    std::vector<Matrix> matrices_;
    std::vector<JointMatrix> palette_;
    Transform root_{}, model_{};
    const ImpactLaunch *launch_ = nullptr;
    PoseView view_{};
    unsigned riseTicks_ = 0;
    bool generic_ = false;
    enum class State { empty, rolling, rising, failed };
    State state_ = State::empty;
    PoseView standingView() const noexcept { return {root_, model_, standing_.data(), standing_.size()}; }
    bool fail() noexcept {
        view_ = {};
        state_ = State::failed;
        return false;
    }
    bool evaluate(const PoseView &pose) noexcept {
        return pose.bones &&
               rig_.evaluate(pose, matrices_.data(), matrices_.size(), palette_.data(), palette_.size());
    }

  public:
    RollPlayer(const animation::MotionAsset &asset, const animation::RecoveryClip &clip,
               const animation::SupportAsset &recovery, const physics::Links &links)
        : rig_(asset.rig), session_(asset, clip), recovery_(asset, links, clip),
          ground_(asset, clip, recovery), genericRise_(asset, links, recovery), standing_(rig_.boneCount()),
          matrices_(rig_.nodeCount()), palette_(rig_.jointCount()) {}
    RollPlayer(const RollPlayer &) = delete;
    RollPlayer &operator=(const RollPlayer &) = delete;
    bool start(const PoseView &standing, const ImpactLaunch &launch, const physics::Bodies &fallen) noexcept {
        view_ = {};
        state_ = State::empty;
        launch_ = nullptr;
        generic_ = false;
        ground_.reset();
        recovery_.reset();
        if (!standing.bones || standing.count != standing_.size() || !launch.ready())
            return fail();
        std::copy_n(standing.bones, standing.count, standing_.data());
        root_ = standing.root;
        model_ = standing.model;
        if (!session_.start(standingView(), launch, fallen) ||
            !recovery_.bind(standingView(), launch.frame()) || !recovery_.follow(session_.bodies()) ||
            !evaluate(recovery_.view()))
            return fail();
        launch_ = &launch;
        state_ = State::rolling;
        view_ = recovery_.view();
        return true;
    }
    bool step(physics::TerrainView terrain, bool blocked = false) noexcept {
        view_ = {};
        if (state_ != State::rolling || !launch_ ||
            session_.drive().clock().state() != physics::RollState::running)
            return fail();
        if (!session_.step(terrain, blocked) || !recovery_.follow(session_.bodies()) ||
            !evaluate(recovery_.view()))
            return fail();
        view_ = recovery_.view();
        return true;
    }
    const RollSession &session() const noexcept { return session_; }
    bool generic() const noexcept { return generic_; }
    const physics::ContactResult *contacts() const noexcept {
        return state_ == State::rising && !generic_ && view_.bones ? ground_.contacts() : nullptr;
    }
    ActorPalette actorPalette(std::uint64_t id) const noexcept {
        if (!id || !view_.bones)
            return {};
        if (state_ == State::rising && generic_)
            return genericRise_.actorPalette(id);
        const auto *data = state_ == State::rising ? ground_.palette() : palette_.data();
        return data ? ActorPalette{id,
                                   {view_.root.v[0], view_.root.v[1], view_.root.v[2]},
                                   data,
                                   rig_.jointCount()}
                    : ActorPalette{};
    }
    bool beginRise(animation::Surface surface, void *context) noexcept {
        view_ = {};
        if (state_ != State::rolling || !launch_ || !surface ||
            (session_.drive().clock().state() != physics::RollState::aligned &&
             session_.drive().clock().state() != physics::RollState::timeout))
            return fail();
        const bool fallback = session_.drive().clock().state() == physics::RollState::timeout;
        Transform newRoot{};
        if (!rollRoot(standingView(), launch_->frame(), session_.bodies()[0].pose, session_.target().yaw,
                      surface, context, newRoot))
            return fail();
        root_ = newRoot;
        recovery_.reset();
        ground_.reset();
        if (!recovery_.bind(standingView(), launch_->frame()))
            return fail();
        if (fallback) {
            if (!recovery_.follow(session_.bodies()) ||
                !genericRise_.start(standingView(), recovery_.view(), surface, context))
                return fail();
        } else if (!recovery_.beginRise(session_.bodies()) ||
                   !ground_.sample(recovery_.view(), 0, surface, context))
            return fail();
        riseTicks_ = 0;
        generic_ = fallback;
        state_ = State::rising;
        view_ = fallback ? genericRise_.view() : ground_.view();
        return true;
    }
    bool riseStep(animation::Surface surface, void *context,
                  const RiseContacts *contacts = nullptr) noexcept {
        view_ = {};
        if (state_ != State::rising || !surface || riseTicks_ >= (generic_ ? 114u : 243u))
            return fail();
        const unsigned next = riseTicks_ + 1;
        if (generic_) {
            if (!genericRise_.step(surface, context))
                return fail();
            riseTicks_ = next;
            view_ = genericRise_.view();
            return true;
        }
        if (!recovery_.sampleRise(double(next) / 60) ||
            !ground_.sample(recovery_.view(), double(next) / 60, surface, context, contacts))
            return fail();
        riseTicks_ = next;
        view_ = ground_.view();
        return true;
    }
    PoseView view() const noexcept { return view_; }
};
} // namespace wild::motion
