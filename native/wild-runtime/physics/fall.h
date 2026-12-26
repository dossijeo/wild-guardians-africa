#pragma once
#include "terrain-contact.h"
namespace wild::physics {
// Borrowed only between accruing a fixed step and integrating it.
struct DynamicRig {
    Bodies *bodies = nullptr;
    const FittedLaunch *fit = nullptr;
};
bool startFall(const FittedLaunch &, Bodies &) noexcept;
bool fallSnapshot(const Bodies &, BodySnapshot &) noexcept;
} // namespace wild::physics
