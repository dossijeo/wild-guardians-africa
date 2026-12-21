#pragma once
#include <array>
#include <cstddef>
#include <cstdint>

// CPU-side observation only: not a GPU timestamp or presentation latency.
template <class Fence, size_t Slots = 64, size_t Samples = 16384> class FenceObservation {
    static_assert(Slots > 0 && Samples > 0, "nonzero capacities");

  public:
    struct Sample {
        uint64_t submitBegin = 0, submitEnd = 0, observed = 0, frame = 0;
        uint32_t width = 0, height = 0;
    };

  private:
    struct Slot {
        Fence fence{};
        Sample sample{};
    };
    std::array<Slot, Slots> slots{};
    std::array<Sample, Samples> samples{};
    size_t pendingCount = 0, nextSample = 0, sampleCount = 0;
    uint64_t droppedFull = 0, abandoned = 0, overwritten = 0, invalidClock = 0;

  public:
    bool available() const { return pendingCount < Slots; }
    void skipped() { ++droppedFull; }
    bool add(Fence fence, const Sample &s) {
        if (!fence || !available() || s.submitEnd < s.submitBegin)
            return false;
        for (auto &slot : slots)
            if (!slot.fence) {
                slot = {fence, s};
                ++pendingCount;
                return true;
            }
        return false;
    }
    template <class Check, class Release, class Clock> void poll(Check check, Release release, Clock now) {
        for (auto &slot : slots) {
            if (!slot.fence || !check(slot.fence))
                continue;
            const auto at = now();
            if (at < slot.sample.submitEnd)
                ++invalidClock;
            else {
                slot.sample.observed = at;
                samples[nextSample] = slot.sample;
                nextSample = (nextSample + 1) % Samples;
                if (sampleCount < Samples)
                    ++sampleCount;
                else
                    ++overwritten;
            }
            release(slot.fence);
            slot = {};
            --pendingCount;
        }
    }
    template <class Release> void abandon(Release release) {
        for (auto &slot : slots)
            if (slot.fence) {
                release(slot.fence);
                slot = {};
                ++abandoned;
                --pendingCount;
            }
    }
    size_t pending() const { return pendingCount; }
    size_t size() const { return sampleCount; }
    const Sample &at(size_t i) const { return samples[(nextSample + Samples - sampleCount + i) % Samples]; }
    uint64_t skippedCount() const { return droppedFull; }
    uint64_t abandonedCount() const { return abandoned; }
    uint64_t overwrittenCount() const { return overwritten; }
    uint64_t invalidClockCount() const { return invalidClock; }
};
