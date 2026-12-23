#pragma once
#include "recovery-launch.h"
#include "../../motion/recovery-instance.h"
#include <cmath>
#include <limits>
#include <stdexcept>

namespace wild::animation {
inline void checkRecoveryLifecycle(motion::RecoveryInstance &actor, const RecoveryLaunch &launch,
                                   physics::TerrainView terrain, Surface surface, void *context) {
    auto require = [](bool ok, const char *message) {
        if (!ok)
            throw std::runtime_error(message);
    };
    auto invalidSurface = [](void *, double, double) -> double {
        return std::numeric_limits<double>::quiet_NaN();
    };
    auto validView = [&]() {
        const auto view = actor.view();
        require(view.bones && view.count == launch.bones.size() && actor.palette(),
                "missing recovery output");
        for (std::size_t i = 0; i < view.count; i++)
            for (double v : view.bones[i].v)
                require(std::isfinite(v), "nonfinite recovery transform");
    };
    actor.reset();
    require(!actor.fallStep(terrain), "fall before start accepted");
    require(!actor.beginRise(surface, context), "rise before start accepted");
    require(!actor.riseStep(surface, context), "rise step before start accepted");
    require(actor.start(launch.standing(), launch.frame, launch.fitted), "start rejected");
    validView();
    require(!actor.riseStep(surface, context), "rise step before begin accepted");
    require(actor.fallStep(terrain), "fall step rejected");
    validView();
    require(!actor.beginRise(invalidSurface, nullptr) && !actor.palette() && !actor.view().bones,
            "accepted invalid entry surface");
    require(actor.beginRise(surface, context), "begin rise retry rejected");
    validView();
    require(!actor.fallStep(terrain), "fall during rise accepted");
    require(!actor.riseStep(invalidSurface, nullptr) && !actor.palette() && !actor.contacts(),
            "invalid surface accepted");
    require(actor.riseStep(surface, context), "rise retry rejected");
    validView();
    actor.reset();
    require(!actor.riseStep(surface, context), "reset did not clear phase");
    require(actor.start(launch.standing(), launch.frame, launch.fitted), "restart rejected");
    validView();
    require(!actor.fallStep({}) && !actor.view().bones && !actor.fallStep(terrain),
            "resumed invalid physics");
    actor.reset();
}
} // namespace wild::animation
