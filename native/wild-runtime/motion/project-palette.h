#pragma once
#include "palette-exchange.h"
#include "render-palette.h"
#include <cmath>
#include <cstdint>
#include <limits>

namespace wild::motion {
// Two passes make failure atomic; extra batch rows need not have an actor.
inline bool projectPalette(PaletteFrame frame, std::uint64_t after, WorldActor *actors,
                           std::size_t count) noexcept {
    if (!frame.batch || frame.sequence == 0 || frame.sequence <= after || (count && !actors))
        return false;
    const auto &batch = *frame.batch;
    // PaletteBatch already guarantees unique IDs and valid matrix spans.
    if (batch.size() && batch.size() - 1 > std::numeric_limits<std::uint32_t>::max())
        return false;
    for (std::size_t i = 0; i < count; i++) {
        const auto &actor = actors[i];
        if (!actor.motionId)
            continue;
        if (!isPaletteAnimal(actor))
            return false;
        for (std::size_t j = 0; j < i; j++)
            if (actors[j].motionId == actor.motionId)
                return false;
        bool found = false;
        for (std::size_t j = 0; j < batch.size(); j++)
            if (batch.id(j) == actor.motionId) {
                for (double v : batch.origin(j))
                    if (!std::isfinite(v) || std::abs(v) > std::numeric_limits<float>::max())
                        return false;
                found = true;
                break;
            }
        if (!found)
            return false;
    }
    for (std::size_t i = 0; i < count; i++) {
        auto &actor = actors[i];
        if (!actor.motionId)
            continue;
        for (std::size_t j = 0; j < batch.size(); j++)
            if (batch.id(j) == actor.motionId) {
                const auto origin = batch.origin(j);
                actor.x = static_cast<float>(origin[0]);
                actor.y = static_cast<float>(origin[1]);
                actor.z = static_cast<float>(origin[2]);
                actor.motionIndex = static_cast<std::uint32_t>(j);
                break;
            }
    }
    return true;
}
} // namespace wild::motion
