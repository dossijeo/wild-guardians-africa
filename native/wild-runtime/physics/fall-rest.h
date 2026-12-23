#pragma once
#include "hinge.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <limits>

namespace wild::physics {
enum class RollReason { none, settled, timeout };
// One call per accepted 60 Hz simulation tick; reset after a new impulse.
class FallRest {
    static_assert(FixedStep::hz == 60, "Update rest thresholds when changing the physics clock");
    std::uint64_t ticks_ = 0, quiet_ = 0, settledTicks_ = 0;
    double speed_ = 0;
    bool settled_ = false;
    RollReason reason_ = RollReason::none;

  public:
    void reset() noexcept {
        ticks_ = quiet_ = settledTicks_ = 0;
        speed_ = 0;
        settled_ = false;
        reason_ = RollReason::none;
    }
    bool step(const Bodies &bodies) noexcept {
        double maxSpeed = 0;
        for (const auto &body : bodies) {
            for (double v : body.linear)
                if (!std::isfinite(v))
                    return false;
            for (double v : body.angular)
                if (!std::isfinite(v))
                    return false;
            const double speed = std::hypot(body.linear[0], body.linear[1], body.linear[2]) +
                                 .12 * std::hypot(body.angular[0], body.angular[1], body.angular[2]);
            if (!std::isfinite(speed))
                return false;
            maxSpeed = std::max(maxSpeed, speed);
        }
        constexpr auto max = (std::numeric_limits<std::uint64_t>::max)();
        if (ticks_ == max || (maxSpeed < .28 && quiet_ == max))
            return false;
        const auto nextTick = ticks_ + 1, nextQuiet = maxSpeed < .28 ? quiet_ + 1 : 0;
        const bool nextSettled = nextTick > 36 && nextQuiet > 15;
        if (nextSettled && settledTicks_ == max)
            return false;
        // The first settled sample marks time zero. Measure whole steps since it.
        const auto nextSettledTicks = nextSettled && settled_ ? settledTicks_ + 1 : 0;
        const auto reason = nextSettledTicks > 18 ? RollReason::settled
                            : nextTick > 300      ? RollReason::timeout
                                                  : RollReason::none;
        ticks_ = nextTick;
        quiet_ = nextQuiet;
        settledTicks_ = nextSettledTicks;
        speed_ = maxSpeed;
        settled_ = nextSettled;
        reason_ = reason;
        return true;
    }
    std::uint64_t ticks() const noexcept { return ticks_; }
    std::uint64_t quietTicks() const noexcept { return quiet_; }
    double speed() const noexcept { return speed_; }
    bool settled() const noexcept { return settled_; }
    RollReason reason() const noexcept { return reason_; }
};
} // namespace wild::physics
