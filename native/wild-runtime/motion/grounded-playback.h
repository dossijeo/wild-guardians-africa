#pragma once
#include "playback.h"
#include "../animation/support.h"
#include <cmath>

namespace wild::motion {
// Optional lift output is a scalar for the single-actor path.
inline bool sampleGrounded(const Playback *actors, const animation::SupportAsset *const *supports,
                           std::size_t count, animation::Surface surface, void *context, PoseArena &arena,
                           PaletteBatch &batch, double *totalLift = nullptr) noexcept {
    auto fail = [&]() noexcept {
        arena.reset();
        batch.reset();
        return false;
    };
    if (totalLift && count != 1)
        return fail();
    if (count && (!actors || !supports || !surface))
        return fail();
    if (!samplePlayback(actors, count, arena, batch))
        return fail();
    for (std::size_t i = 0; i < count; ++i) {
        const auto *support = supports[i];
        if (!support || !actors[i].asset || support->species != actors[i].asset->species ||
            support->jointCount != batch.count(i) || batch.id(i) != actors[i].id)
            return fail();
        animation::Lift lift{};
        if (!animation::measureLift(*support, batch.data() + batch.offset(i), batch.count(i), batch.origin(i),
                                    surface, context, lift) ||
            !std::isfinite(lift.ground) || !std::isfinite(lift.terrain) || lift.ground < 0 ||
            lift.terrain < 0 || !batch.elevate(i, lift.ground + lift.terrain))
            return fail();
        if (totalLift)
            totalLift[i] = lift.ground + lift.terrain;
    }
    return true;
}
} // namespace wild::motion
