#pragma once
#include "impact-group.h"
#include "palette-exchange.h"
#include <cstddef>
#include <cstdint>

namespace wild::motion {
// One temporary matrix span is reused only after publishRows has copied each row.
// A failed row cancels the unpublished slot; neither the group nor the prior frame changes.
inline bool publishImpacts(PaletteExchange &exchange, std::uint64_t seq, const ImpactGroup &group,
                           animation::Surface surface, void *context, JointMatrix *scratch,
                           std::size_t capacity) noexcept {
    if (!group.ready())
        return false;
    const auto count = group.size();
    if (count && (!surface || !scratch || !capacity))
        return false;
    return exchange.publishRows(seq, count, [&](std::size_t index) noexcept -> ActorPalette {
        const auto *owner = group.at(index);
        if (!owner || !owner->active() || owner->sequence().pending())
            return {};
        return owner->sequence().project(surface, context, scratch, capacity);
    });
}
} // namespace wild::motion
