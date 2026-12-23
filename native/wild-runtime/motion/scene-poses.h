#pragma once
#include "animal-group.h"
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
                              void *context, JointMatrix *scratch, std::size_t capacity) noexcept {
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
    // publishRows checks capacity before touching rows. Its batch verifies
    // unique ids across both sources and cancels the entire frame on error.
    return exchange.publishRows(seq, count + group.size(), [&](std::size_t i) noexcept -> ActorPalette {
        if (i < count)
            return sampleAnimalRow(rows[i], sources, sourceCount, elapsed, surface, context);
        const auto *owner = group.at(i - count);
        if (!owner)
            return {};
        return owner->sequence().project(surface, context, scratch, capacity);
    });
}
} // namespace wild::motion
