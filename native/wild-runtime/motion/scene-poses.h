#pragma once
#include "animal-group.h"
#include "exit-blend.h"
#include "impact-group.h"
#include "palette-exchange.h"
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <limits>

namespace wild::motion {
// Samples each ordinary row and copies it before visiting the next one; physical
// rows follow in group order and borrow the same scratch only for that call.
inline bool publishScenePoses(PaletteExchange &exchange, std::uint64_t seq, const CampaignAnimal *rows,
                              std::size_t count, const AnimalSource *sources, std::size_t sourceCount,
                              double elapsed, const ImpactGroup &group, animation::Surface surface,
                              void *context, JointMatrix *scratch, std::size_t capacity,
                              const ExitBlend *const *exits = nullptr, std::size_t exitCount = 0) noexcept {
    if (!seq || !std::isfinite(elapsed) || elapsed < 0 || (count && !rows) ||
        !validAnimalSources(sources, sourceCount) || !group.ready() ||
        count > std::numeric_limits<std::size_t>::max() - group.size())
        return false;
    if ((count || group.size()) && !surface)
        return false;
    if (group.size() && (!scratch || !capacity))
        return false;
    // ready() checks that every active owner has the same confirmed time.
    if (group.size() && group.at(0)->confirmedAt() != elapsed)
        return false;
    // Reject oversized input before the exit lookup scans any rows.
    if (count + group.size() > exchange.maxActors() || exitCount > 3 || (exitCount && !exits))
        return false;
    for (std::size_t e = 0; e < exitCount; ++e) {
        if (!exits[e] || exits[e]->elapsed() != elapsed)
            return false;
        const auto palette = exits[e]->actorPalette();
        if (!palette.id || !palette.data || !palette.count)
            return false;
        for (std::size_t j = 0; j < e; ++j)
            if (exits[j]->actorPalette().id == palette.id)
                return false;
        std::size_t matches = 0;
        for (std::size_t i = 0; i < count; ++i)
            if (rows[i].state.id == palette.id) {
                if (rows[i].species != exits[e]->species())
                    return false;
                ++matches;
            }
        if (matches != 1)
            return false;
    }
    // publishRows checks capacity before touching rows. Its batch verifies
    // unique ids across both sources and cancels the entire frame on error.
    return exchange.publishRows(seq, count + group.size(), [&](std::size_t i) noexcept -> ActorPalette {
        if (i < count) {
            // Validate the real row once even when replacing its palette.
            const auto ordinary = sampleAnimalRow(rows[i], sources, sourceCount, elapsed, surface, context);
            if (!ordinary.id || !ordinary.data || !ordinary.count)
                return {};
            for (std::size_t e = 0; e < exitCount; ++e) {
                const auto overridePalette = exits[e]->actorPalette();
                if (overridePalette.id == ordinary.id) {
                    if (overridePalette.count != ordinary.count)
                        return {};
                    return overridePalette;
                }
            }
            return ordinary;
        }
        const auto *owner = group.at(i - count);
        if (!owner)
            return {};
        return owner->sequence().project(surface, context, scratch, capacity);
    });
}
} // namespace wild::motion
