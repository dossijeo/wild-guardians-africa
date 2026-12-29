#pragma once
#include <string_view>
#include <utility>

namespace wild::campaign {
// The simulation rejects unknown species. The scene reader reports malformed
// input without throwing. Both use the same authored growth clock.
inline constexpr std::pair<std::string_view,double> cropGrowth[] = {
#include "crop-rules.inc"
};
inline constexpr double growthSeconds(std::string_view species) {
    for (const auto &[id, seconds] : cropGrowth)
        if (id == species) return seconds;
    return 0.;
}
} // namespace wild::campaign
