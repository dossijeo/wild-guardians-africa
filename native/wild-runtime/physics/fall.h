#pragma once
#include "terrain-contact.h"
namespace wild::physics {
bool startFall(const FittedLaunch &, Bodies &) noexcept;
bool fallSnapshot(const Bodies &, BodySnapshot &) noexcept;
} // namespace wild::physics
