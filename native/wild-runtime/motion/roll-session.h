#pragma once
#include "roll-target.h"
#include "impact-launch.h"
#include "../physics/roll-drive.h"
#include "../physics/terrain-contact.h"

namespace wild::motion {
// The ImpactLaunch must stay alive and unchanged through the session.
class RollSession {
    friend class ImpactSequence;
    RollTarget targetBuilder_;
    physics::RollDrive drive_{};
    physics::Bodies bodies_{};
    physics::RollOrientation target_{};
    const ImpactLaunch *launch_ = nullptr;

  public:
    RollSession(const animation::MotionAsset &asset, const animation::RecoveryClip &clip)
        : targetBuilder_(asset, clip) {}
    RollSession(const RollSession &) = delete;
    RollSession &operator=(const RollSession &) = delete;
    bool start(const PoseView &standing, const ImpactLaunch &launch, const physics::Bodies &fallen) noexcept {
        launch_ = nullptr;
        if (!launch.ready())
            return false;
        physics::RollOrientation target{};
        if (!targetBuilder_.prepare(standing, launch.links(), launch.frame(), fallen[0].pose.orientation,
                                    target))
            return false;
        physics::RollDrive drive;
        if (!drive.start(fallen, target.target))
            return false;
        bodies_ = fallen;
        target_ = target;
        drive_ = drive;
        launch_ = &launch;
        return true;
    }
    bool step(physics::TerrainView terrain, bool blocked = false) noexcept {
        if (!launch_ || !launch_->ready())
            return false;
        auto nextBodies = bodies_;
        auto nextDrive = drive_;
        if (!nextDrive.drive(nextBodies, launch_->fitted().launch.parts, blocked) ||
            !launch_->terrainStep(nextBodies, terrain, {0, -9.81, 0}))
            return false;
        bodies_ = nextBodies;
        drive_ = nextDrive;
        return true;
    }
    const physics::Bodies &bodies() const noexcept { return bodies_; }
    const physics::RollDrive &drive() const noexcept { return drive_; }
    const physics::RollOrientation &target() const noexcept { return target_; }
};
} // namespace wild::motion
