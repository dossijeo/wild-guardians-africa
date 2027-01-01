#pragma once
#include "../physics/fixed-step.h"

namespace wild::motion::knockdown {
// A headless session owns the reservation even when no frames are drawn.
// The articulated fall and the authored rise use the same simulation clock.
inline constexpr unsigned fallTicks = 150;
inline constexpr unsigned riseTicks = 243; // 4.05 s including entry and transfer to Walking
inline constexpr unsigned ticks = fallTicks + riseTicks;
inline constexpr double seconds = double(ticks) / physics::FixedStep::hz;
} // namespace wild::motion::knockdown
