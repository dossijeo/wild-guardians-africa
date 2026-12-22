#pragma once
#include <chrono>
#include <cstdint>
#include <limits>

namespace wild::physics {
// Simulation time only. Store nanoseconds multiplied by Hz to avoid rounding
// a 1/60 s step. A job budget limits work per call without dropping any debt.
class FixedStep {
public:
    static constexpr std::uint64_t hz = 60;
    static constexpr double seconds = 1.0 / hz;
    bool add(std::chrono::nanoseconds elapsed) noexcept {
        if (elapsed.count() < 0) return false;
        const auto ns = static_cast<std::uint64_t>(elapsed.count());
        if (ns > (std::numeric_limits<std::uint64_t>::max() - units_) / hz) return false;
        units_ += ns * hz;
        return true;
    }
    std::uint64_t pending() const noexcept { return units_ / unit; }
    std::uint64_t ticks() const noexcept { return ticks_; }

    // A failed step stays pending. The owner must only acknowledge committed steps.
    template<class Step> unsigned run(unsigned limit, Step&& step) {
        unsigned done = 0;
        while (done < limit && units_ >= unit && step(ticks_, seconds)) {
            units_ -= unit;
            ++ticks_;
            ++done;
        }
        return done;
    }
private:
    static constexpr std::uint64_t unit = 1000000000;
    std::uint64_t units_ = 0, ticks_ = 0;
};
} // namespace wild::physics
