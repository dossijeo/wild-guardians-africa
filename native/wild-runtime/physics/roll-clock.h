#pragma once
#include "fixed-step.h"
#include <cmath>
#include <limits>

namespace wild::physics {
enum class RollState { running, aligned, timeout };
// Only a confirmed contact with a recovering body counts as blocked.
class RollClock {
    static_assert(FixedStep::hz == 60, "Roll windows assume 60 Hz");

  public:
    bool step(double error, double speed, bool blocked) noexcept {
        if (state_ != RollState::running || !std::isfinite(error) || error < 0 || !std::isfinite(speed) ||
            speed < 0)
            return false;
        ++ticks_;
        if (ticks_ >= 204 && blocked && delay_ < 150)
            ++delay_;
        quiet_ = error < .45 && speed < .65 ? quiet_ + 1 : 0;
        if (error < progressError_ - .1) {
            progressError_ = error;
            progressAt_ = ticks_;
        }
        const bool progressing = ticks_ - progressAt_ <= 30 && ticks_ < 210 + delay_ + 90;
        if (quiet_ >= 9)
            state_ = RollState::aligned;
        else if (ticks_ >= 210 + delay_ && !progressing)
            state_ = RollState::timeout;
        return true;
    }
    void reset() noexcept {
        ticks_ = quiet_ = delay_ = progressAt_ = 0;
        progressError_ = std::numeric_limits<double>::infinity();
        state_ = RollState::running;
    }
    RollState state() const noexcept { return state_; }
    unsigned ticks() const noexcept { return ticks_; }
    unsigned quiet() const noexcept { return quiet_; }
    unsigned delay() const noexcept { return delay_; }

  private:
    unsigned ticks_ = 0, quiet_ = 0, delay_ = 0, progressAt_ = 0;
    double progressError_ = std::numeric_limits<double>::infinity();
    RollState state_ = RollState::running;
};
} // namespace wild::physics
