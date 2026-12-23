#pragma once
#include "collider-pose.h"
#include "../physics/fitted-launch.h"
#include "../physics/terrain-hull.h"
#include "impact-data.h"
#include "ragdoll-data.h"
#include <cmath>
#include <vector>

namespace wild::motion {
// Assets must outlive this workspace and any recovery borrowing fitted().
class ImpactLaunch {
    const animation::MotionAsset &asset_;
    physics::Links links_;
    ColliderPose colliders_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> palette_;
    physics::BodyFrame frame_{};
    physics::FittedLaunch fitted_{};
    physics::terrain_detail::TerrainHulls hulls_{};
    bool ready_ = false;

  public:
    ImpactLaunch(const animation::MotionAsset &asset, const physics::ColliderAsset &collider)
        : asset_(asset), links_(physics::bindLinks(asset, physics::ragdollSpecs)),
          colliders_(asset, collider), world_(asset.rig.nodeCount()), palette_(asset.rig.jointCount()) {}
    ImpactLaunch(const ImpactLaunch &) = delete;
    ImpactLaunch &operator=(const ImpactLaunch &) = delete;
    bool prepare(const PoseView &standing, const physics::Hit &hit, double heading) noexcept {
        ready_ = false;
        if (!standing.bones || standing.count != asset_.rig.boneCount() || !std::isfinite(heading) ||
            !std::isfinite(hit.at) || hit.at < 0 || !std::isfinite(hit.ground) ||
            !std::isfinite(hit.intensity) || hit.intensity < 0)
            return false;
        for (double v : hit.point)
            if (!std::isfinite(v))
                return false;
        for (double v : hit.direction)
            if (!std::isfinite(v))
                return false;
        for (double v : standing.root.v)
            if (!std::isfinite(v))
                return false;
        for (double v : standing.model.v)
            if (!std::isfinite(v))
                return false;
        const double scale = standing.model.v[7];
        if (!(scale > 0) || standing.model.v[8] != scale || standing.model.v[9] != scale)
            return false;
        const auto profile = physics::impactProfile(asset_.species);
        if (!std::isfinite(profile.mass) || profile.mass <= 0)
            return false;
        if (!asset_.rig.evaluate(standing, world_.data(), world_.size(), palette_.data(), palette_.size()))
            return false;
        const physics::Point origin{standing.root.v[0], standing.root.v[1], standing.root.v[2]};
        if (!physics::captureFrame(links_, world_.data(), world_.size(), origin, frame_) ||
            !colliders_.fit(world_.data(), world_.size(), origin, frame_, fitted_.volumes))
            return false;
        const physics::LaunchInput input{hit.direction, {0, 0, 0}, hit.intensity,
                                         profile.mass,  scale,     heading};
        // prepareFittedLaunch builds a temporary before writing out, so the fitted hulls can share storage.
        if (!physics::prepareFittedLaunch(frame_, links_, physics::ragdollSpecs, input, fitted_.volumes,
                                          fitted_))
            return false;
        if (!physics::terrain_detail::prepareTerrainHulls(fitted_, hulls_))
            return false;
        ready_ = true;
        return true;
    }
    const physics::Links &links() const noexcept { return links_; }
    const physics::BodyFrame &frame() const noexcept { return frame_; }
    const physics::FittedLaunch &fitted() const noexcept { return fitted_; }
    bool terrainStep(physics::Bodies &bodies, physics::TerrainView terrain,
                     const physics::Point &gravity) const noexcept {
        return ready_ && physics::terrain_detail::stepPrepared(bodies, fitted_, hulls_, terrain, gravity);
    }
    bool ready() const noexcept { return ready_; }
};
} // namespace wild::motion
