#pragma once
#include "../frame-trace.h"
#include <algorithm>
#include <array>
#include <SDL3/SDL.h>

namespace wild::engine {
// Submission intervals on the SDL thread. These CPU durations include waits,
// and do not claim to measure GPU execution or physical display refresh.
class FrameReport {
    uint64_t previous = 0, span = 0, acquire = 0, record = 0, submit = 0;
    std::array<uint64_t, 60> intervals{};
    size_t count = 0;
    uint64_t longest = 0;
    FrameSample peak{};
    unsigned over33 = 0, over50 = 0;
    unsigned width = 0, height = 0;

  public:
    void reset() {
        count = previous = span = acquire = record = submit = longest = 0;
        over33 = over50 = 0;
    }
    template<class ReadStats>
    void push(const FrameSample &sample, ReadStats stats) {
        if (!previous || width != sample.width || height != sample.height || sample.endNs < previous) {
            reset();
            previous = sample.endNs;
            width = sample.width;
            height = sample.height;
            return;
        }
        const auto elapsed = sample.endNs - previous;
        if (!count || elapsed > longest) {
            longest = elapsed;
            peak = sample;
        }
        over33 += elapsed > 33333333;
        over50 += elapsed > 50000000;
        intervals[count++] = elapsed;
        span += elapsed;
        previous = sample.endNs;
        acquire += sample.acquireNs;
        record += sample.prepareNs;
        submit += sample.submitNs;
        if (count != intervals.size()) return;
        std::sort(intervals.begin(), intervals.end());
        const auto s = stats();
        const double divisor = count * 1e6;
        // The rest of the same interval includes post-submit work, SDL
        // events and scheduler delays. Never attribute all of it to the GPU.
        const auto measured = peak.acquireNs + peak.prepareNs + peak.submitNs;
        const double other = longest > measured ? (longest - measured) / 1e6 : 0.;
        SDL_LogDebug(SDL_LOG_CATEGORY_APPLICATION,
            "WG_SUBMISSIONS size=%ux%u n=%u mean_ms=%.3f p95_ms=%.3f max_ms=%.3f "
            "acquire_ms=%.3f record_ms=%.3f submit_ms=%.3f base=%u detail=%u loads=%u evictions=%u errors=%u "
            "over33=%u over50=%u peak_acquire_ms=%.3f peak_record_ms=%.3f peak_submit_ms=%.3f peak_other_ms=%.3f",
            width, height, unsigned(count), span / divisor, intervals[(count * 95 + 99) / 100 - 1] / 1e6,
            intervals.back() / 1e6, acquire / divisor, record / divisor, submit / divisor,
            s.basePages, s.detailPages, s.loads, s.evictions, s.errors, over33, over50,
            peak.acquireNs / 1e6, peak.prepareNs / 1e6, peak.submitNs / 1e6, other);
        count = span = acquire = record = submit = 0;
        over33 = over50 = 0;
    }
};
} // namespace wild::engine
