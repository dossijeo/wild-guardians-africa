#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <iostream>
#include <limits>
#include <stdexcept>

namespace raid_test {
// CPU wall times and thread-local allocation counts, aggregated per frame.
// This diagnostic does not measure GPU execution or frame rate.
class CostTrace {
    struct Sample {
        bool published;
        double time[3];
        std::size_t calls[3];
    };
    std::array<Sample, 512> samples_{};
    std::size_t size_ = 0;

  public:
    void push(bool published, double advanceUs, double prepareUs, double submitUs, std::size_t advanceCalls,
              std::size_t prepareCalls, std::size_t submitCalls) {
        if (size_ == samples_.size())
            throw std::out_of_range("CostTrace capacity exceeded");
        if (!std::isfinite(advanceUs) || advanceUs < 0 || !std::isfinite(prepareUs) || prepareUs < 0 ||
            !std::isfinite(submitUs) || submitUs < 0)
            throw std::invalid_argument("Invalid CostTrace timing");
        samples_[size_++] = {
            published, {advanceUs, prepareUs, submitUs}, {advanceCalls, prepareCalls, submitCalls}};
    }
    void report() const {
        std::cout << "raid CPU trace frames=" << size_
                  << " (times us, thread-local new calls; not GPU/FPS)\n";
        for (bool published : {false, true}) {
            std::size_t n = 0;
            for (std::size_t i = 0; i < size_; i++)
                if (samples_[i].published == published)
                    n++;
            std::cout << (published ? "published" : "unchanged") << " frames=" << n << '\n';
            if (!n)
                continue;
            const char *names[] = {"advance", "prepare", "submit"};
            for (int stage = 0; stage < 3; stage++) {
                std::array<double, 512> times{};
                std::size_t at = 0, total = 0, peak = 0;
                for (std::size_t i = 0; i < size_; i++)
                    if (samples_[i].published == published) {
                        times[at++] = samples_[i].time[stage];
                        const auto calls = samples_[i].calls[stage];
                        if (calls > std::numeric_limits<std::size_t>::max() - total)
                            throw std::overflow_error("CostTrace allocation count overflow");
                        total += calls;
                        peak = std::max(peak, calls);
                    }
                std::sort(times.begin(), times.begin() + n);
                const auto percentile = [&](std::size_t p) { return times[(n * p + 99) / 100 - 1]; };
                std::cout << "  " << names[stage] << " p50_us=" << percentile(50)
                          << " p95_us=" << percentile(95) << " max_us=" << times[n - 1]
                          << " new_total=" << total << " new_peak=" << peak << '\n';
            }
        }
    }
};
} // namespace raid_test
