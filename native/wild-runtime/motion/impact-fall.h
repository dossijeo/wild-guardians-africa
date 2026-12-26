#pragma once
#include "fall-recovery.h"
#include "impact-launch.h"
#include "palette-exchange.h"
#include "../physics/fall-rest.h"
#include "../physics/reimpulse.h"
#include <algorithm>
#include <vector>

namespace wild::motion {
// ImpactLaunch, assets and links must outlive the active fall.
class ImpactFall {
    friend class ImpactSequence;
    const animation::Rig &rig_;
    double mass_;
    FallRecovery player_;
    std::vector<Transform> standingBones_;
    std::vector<Matrix> matrices_;
    std::vector<JointMatrix> palette_;
    Transform root_{}, model_{};
    physics::Bodies bodies_{};
    physics::FallRest rest_{};
    const ImpactLaunch *launch_ = nullptr;
    PoseView view_{};
    bool active_ = false;
    bool fail() noexcept {
        active_ = false;
        launch_ = nullptr;
        view_ = {};
        return false;
    }
    bool evaluate(const PoseView &pose) noexcept {
        return rig_.evaluate(pose, matrices_.data(), matrices_.size(), palette_.data(), palette_.size());
    }

  public:
    ImpactFall(const animation::MotionAsset &asset, const physics::Links &links,
               const animation::RecoveryClip &clip)
        : rig_(asset.rig), mass_(physics::impactProfile(asset.species).mass), player_(asset, links, clip),
          standingBones_(rig_.boneCount()), matrices_(rig_.nodeCount()), palette_(rig_.jointCount()) {}
    ImpactFall(const ImpactFall &) = delete;
    ImpactFall &operator=(const ImpactFall &) = delete;
    ImpactFall(ImpactFall &&) = delete;
    ImpactFall &operator=(ImpactFall &&) = delete;
    bool start(const PoseView &pose, const ImpactLaunch &launch) noexcept {
        active_ = false;
        view_ = {};
        launch_ = nullptr;
        rest_.reset();
        player_.reset();
        if (!launch.ready() || !pose.bones || pose.count != standingBones_.size())
            return fail();
        std::copy_n(pose.bones, pose.count, standingBones_.data());
        root_ = pose.root;
        model_ = pose.model;
        const PoseView saved{root_, model_, standingBones_.data(), standingBones_.size()};
        if (!physics::startFall(launch.fitted(), bodies_) || !player_.bind(saved, launch.frame()) ||
            !evaluate(player_.view()))
            return fail();
        launch_ = &launch;
        active_ = true;
        view_ = player_.view();
        return true;
    }
    bool step(physics::TerrainView terrain) noexcept {
        view_ = {};
        if (!active_ || !launch_ || rest_.reason() != physics::RollReason::none)
            return fail();
        if (!launch_->terrainStep(bodies_, terrain, {0, -9.81, 0}) || !player_.follow(bodies_) ||
            !evaluate(player_.view()) || !rest_.step(bodies_))
            return fail();
        view_ = player_.view();
        return true;
    }
    // Data rejections preserve the current pose and clock. The source may alias bodies_.
    bool reimpulse(const physics::Bodies &source, const physics::Hit &hit) noexcept {
        if (!active_ || !launch_ || !launch_->ready() || !std::isfinite(mass_) || mass_ <= 0 ||
            !std::isfinite(hit.at) || hit.at < 0 || !std::isfinite(hit.ground) ||
            !std::isfinite(hit.intensity) || hit.intensity < 0)
            return false;
        for (double v : hit.point)
            if (!std::isfinite(v))
                return false;
        for (double v : hit.direction)
            if (!std::isfinite(v))
                return false;
        physics::Bodies candidate = source;
        const physics::LaunchInput input{hit.direction, {0, 0, 0}, hit.intensity, mass_, 1, 0};
        if (!physics::reimpulse(candidate, input))
            return false;
        // Follow/evaluate use internal scratch; an internal failure invalidates the borrowed view.
        if (!player_.follow(candidate) || !evaluate(player_.view()))
            return fail();
        bodies_ = candidate;
        rest_.reset();
        view_ = player_.view();
        return true;
    }
    PoseView standing() const noexcept {
        return active_ ? PoseView{root_, model_, standingBones_.data(), standingBones_.size()} : PoseView{};
    }
    const physics::Bodies &bodies() const noexcept { return bodies_; }
    const physics::FallRest &rest() const noexcept { return rest_; }
    ActorPalette actorPalette(std::uint64_t id) const noexcept {
        if (!active_ || !view_.bones || !id || palette_.empty())
            return {};
        return {id, {view_.root.v[0], view_.root.v[1], view_.root.v[2]}, palette_.data(), palette_.size()};
    }
};
} // namespace wild::motion
