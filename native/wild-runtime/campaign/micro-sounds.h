#pragma once
#include "micro-catalog.h"

namespace wild::campaign::micro {
// Quiet, existing field cues. Never play a second economic chime on success.
inline const char *appearSound(std::string_view type) {
    const auto *d=find(type);
    if (!d) return nullptr;
    switch (d->family) {
    case Family::Collect: case Family::Gather: case Family::Pull:return "farm_sack_handle";
    case Family::Scatter: case Family::Brush: case Family::Rub:return "farm_seeds_drop";
    case Family::Hold: case Family::Swirl:return "spirit_touch";
    default:return "farm_harvest_pick";
    }
}
inline const char *touchSound(std::string_view type) {
    const auto *d=find(type);
    if (!d) return nullptr;
    if (type=="grain") return "farm_sack_handle";
    if (type=="fallingdebris") return "wall_debris_small";
    switch (d->family) {
    case Family::Pull:return "farm_plant_pull";
    case Family::Hold:return "farm_harvest_pick";
    case Family::Scatter: case Family::Brush: case Family::Rub:return "farm_sack_handle";
    case Family::Guide: case Family::Catch:return "farm_plant_pull";
    default:return "farm_seeds_drop";
    }
}
inline const char *finishSound(std::string_view type,int credit) {
    if (credit>0) return "eco_gain";
    const auto *d=find(type);
    if (!d) return nullptr;
    return d->effect==Effect::growth ? "farm_harvest_pick" : "spirit_touch";
}
} // namespace wild::campaign::micro
