#pragma once
#include "../world-frame.h"
#include "palette-batch.h"
#include <cmath>
#include <cstdint>
#include <limits>

namespace wild::motion {
inline bool isPaletteAnimal(const WorldActor &actor) noexcept {
    const auto &m = actor.model;
    return actor.motionId && actor.bones.empty() && actor.yaw == 0 && actor.scale == 1 &&
           (m == "warthog" || m == "lion" || m == "hyena" || m == "buffalo" || m == "rhino");
}
inline bool resolveRenderPalette(const WorldActor &actor, const PaletteBatch *batch, std::size_t joints,
                                 std::uint32_t &offset) noexcept {
    if (!isPaletteAnimal(actor) || !batch || !joints || !std::isfinite(actor.x) || !std::isfinite(actor.y) ||
        !std::isfinite(actor.z))
        return false;
    const std::size_t index = actor.motionIndex;
    if (index >= batch->size() || batch->id(index) != actor.motionId || batch->count(index) != joints)
        return false;
    const auto origin = batch->origin(index);
    for (double v : origin)
        if (!std::isfinite(v) || std::abs(v) > std::numeric_limits<float>::max())
            return false;
    if (static_cast<float>(origin[0]) != actor.x || static_cast<float>(origin[1]) != actor.y ||
        static_cast<float>(origin[2]) != actor.z)
        return false;
    const auto first = batch->offset(index);
    if (first > batch->used() || joints > batch->used() - first ||
        first > std::numeric_limits<std::uint32_t>::max() / 4u)
        return false;
    offset = static_cast<std::uint32_t>(first * 4u);
    return true;
}
} // namespace wild::motion
