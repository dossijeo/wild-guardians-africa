#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <iostream>
#include <stdexcept>

namespace wild::animation {
// Times represent all actors together per fixed tick, in microseconds.
class RecoveryProfile {
  public:
    explicit RecoveryProfile(std::size_t actors) : actors_(actors) {
        if (!actors)
            throw std::invalid_argument("Recovery profile needs actors");
    }
    void add(bool rising, double microseconds) {
        if (!std::isfinite(microseconds) || microseconds < 0)
            throw std::invalid_argument("Invalid recovery timing");
        if (rising) {
            if (riseCount_ == rise_.size())
                throw std::out_of_range("Too many recovery timings");
            rise_[riseCount_++] = microseconds;
        } else {
            if (fallCount_ == fall_.size())
                throw std::out_of_range("Too many fall timings");
            fall_[fallCount_++] = microseconds;
        }
    }
    void report() const {
        if (fallCount_ != fall_.size() || riseCount_ != rise_.size())
            throw std::runtime_error("Incomplete recovery profile");
        std::cout << "actors=" << actors_ << '\n';
        print("fall", fall_);
        print("recovery", rise_);
    }

  private:
    template <std::size_t N> static void print(const char *label, std::array<double, N> values) {
        double sum = 0;
        std::size_t slow = 0;
        for (double value : values) {
            sum += value;
            if (value > 16667)
                ++slow;
        }
        if (!std::isfinite(sum))
            throw std::overflow_error("Recovery timing sum overflow");
        std::sort(values.begin(), values.end());
        const auto rank = [&](unsigned percent) { return values[(N * percent + 99) / 100 - 1]; };
        std::cout << label << " n=" << N << " p50_us=" << rank(50) << " p95_us=" << rank(95)
                  << " p99_us=" << rank(99) << " max_us=" << values.back() << " mean_us=" << sum / N
                  << " over_16667us=" << slow << '\n';
    }
    std::size_t actors_, fallCount_ = 0, riseCount_ = 0;
    std::array<double, 150> fall_{};
    std::array<double, 243> rise_{};
};
} // namespace wild::animation
