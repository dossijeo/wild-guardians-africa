#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <stdexcept>
#include <vector>
// A plan is copied into each mix request. Only an accepted result advances playback state.
namespace gameplay_scene {
constexpr size_t tracks = 10;
using Levels = std::array<double, tracks>;
struct Curve {
    double from = 0, to = 0, start = 0, end = 0;
};
struct Task {
    size_t track;
    double to, when;
};
struct Policy {
    double bpm, gridOffset, quantize, fade;
    std::array<bool, tracks> anchor;
};
class RampPlan {
  public:
    RampPlan(Policy policy, Levels initial, double origin) : policy_(policy), origin_(origin) {
        if (!std::isfinite(origin) || !std::isfinite(policy.bpm) || policy.bpm <= 0 ||
            !std::isfinite(policy.gridOffset) || !std::isfinite(policy.quantize) || policy.quantize <= 0 ||
            !std::isfinite(policy.fade) || policy.fade <= 0)
            throw std::invalid_argument("invalid policy");
        for (size_t i = 0; i < tracks; ++i) {
            validate(initial[i]);
            curves_[i] = {initial[i], initial[i], 0, 0};
        }
    }
    double value(size_t i, double t) const {
        const auto &c = curves_.at(i);
        if (t <= c.start)
            return c.from;
        if (t >= c.end)
            return c.to;
        return c.from + (c.to - c.from) * (t - c.start) / (c.end - c.start);
    }
    void transition(const Levels &target, double now) {
        if (!std::isfinite(now))
            throw std::invalid_argument("invalid clock");
        for (double x : target)
            validate(x);
        std::vector<size_t> diff;
        for (size_t i = 0; i < tracks; ++i)
            if (std::abs(value(i, now) - target[i]) > .015)
                diff.push_back(i);
        std::stable_sort(diff.begin(), diff.end(), [&](size_t a, size_t b) {
            bool aa = value(a, now) < .12 && target[a] > .12, bb = value(b, now) < .12 && target[b] > .12;
            if (aa != bb)
                return aa;
            return int(policy_.anchor[a]) < int(policy_.anchor[b]);
        });
        pending_.clear();
        const double bar = 240. / policy_.bpm, step = bar * policy_.quantize,
                     origin = origin_ + policy_.gridOffset;
        double when = origin + std::ceil((now + .2 - origin) / step) * step;
        for (auto id : diff) {
            pending_.push_back({id, target[id], when});
            when += std::max(bar, policy_.fade + .15);
        }
    }
    void advance(double now) {
        if (!std::isfinite(now))
            throw std::invalid_argument("invalid clock");
        size_t count = 0;
        while (count < pending_.size() && pending_[count].when <= now + .18) {
            auto t = pending_[count++];
            const auto at = std::max(now + .01, t.when);
            const auto from = value(t.track, at);
            curves_[t.track] = {from, t.to, at, at + policy_.fade};
        }
        pending_.erase(pending_.begin(), pending_.begin() + count);
    }
    const std::vector<Task> &pending() const { return pending_; }

  private:
    static void validate(double v) {
        if (!std::isfinite(v) || v < 0 || v > 1)
            throw std::invalid_argument("invalid level");
    }
    Policy policy_;
    double origin_;
    std::array<Curve, tracks> curves_{};
    std::vector<Task> pending_;
};
// One stereo sample per stem, mixed once with the interpolated layer gains.
// This quantizes only after accumulation; unlike a crossfade of two clipped
// premixes, shared stems need not be decoded twice.
inline std::array<int16_t, 2> mix(const std::array<std::array<int16_t, 2>, tracks> &stems,
                                  const RampPlan &plan, double t, double scale) {
    if (!std::isfinite(t) || !std::isfinite(scale) || scale < 0 || scale > 1)
        throw std::invalid_argument("invalid mix time or scale");
    std::array<int16_t, 2> out{};
    for (size_t c = 0; c < 2; ++c) {
        double sum = 0;
        for (size_t i = 0; i < tracks; ++i)
            sum += stems[i][c] * plan.value(i, t) * scale;
        out[c] = int16_t(std::lround(std::clamp(sum, -32768., 32767.)));
    }
    return out;
}
} // namespace gameplay_scene
