#pragma once
#include "clip.h"
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::animation {
// Tracks have already been validated by Clip. Intermediate samples match the
// Float32Array writes used by actor-track.mjs, including before normalization.
inline std::size_t upperKey(const std::vector<float> &times, double time) noexcept {
    return static_cast<std::size_t>(std::upper_bound(times.begin(), times.end(), time) - times.begin());
}
inline bool sampleTrack(const Track &track, double time, const std::vector<float> &times, std::size_t lo,
                        motion::Transform &dest) noexcept {
    if (!std::isfinite(time) || time < 0 || times.empty() || lo > times.size())
        return false;
    const bool rotation = track.channel == Channel::Rotation;
    const std::size_t size = rotation ? 4 : 3;
    const std::size_t offset = rotation ? 3 : (track.channel == Channel::Translation ? 0 : 7);
    if (track.channel != Channel::Translation && track.channel != Channel::Rotation &&
        track.channel != Channel::Scale)
        return false;
    if (track.values.size() / size != times.size() || track.values.size() % size)
        return false;
    const std::size_t i = lo ? lo - 1 : 0, j = std::min(times.size() - 1, lo);
    const double t = i == j || track.step ? 0.0 : (time - times[i]) / (double(times[j]) - times[i]);
    double a = 1.0 - t, b = t;
    if (rotation) {
        double dot = 0;
        for (std::size_t k = 0; k < 4; k++)
            dot += double(track.values[i * 4 + k]) * track.values[j * 4 + k];
        const double square = 1.0 - dot * dot;
        if (square > std::numeric_limits<double>::epsilon()) {
            const double sine = std::sqrt(square), angle = std::atan2(sine, std::abs(dot));
            a = std::sin(a * angle) / sine;
            b = std::sin(b * angle) / sine;
        }
        if (dot < 0)
            b = -b;
    }
    float out[4]{};
    for (std::size_t k = 0; k < size; k++) {
        out[k] = static_cast<float>(double(track.values[i * size + k]) * a +
                                    double(track.values[j * size + k]) * b);
        if (!std::isfinite(out[k]))
            return false;
    }
    if (rotation && t > 0 && t < 1) {
        const double n = std::hypot(std::hypot(double(out[0]), double(out[1])),
                                    std::hypot(double(out[2]), double(out[3])));
        if (!(n > 0) || !std::isfinite(n))
            return false;
        for (std::size_t k = 0; k < 4; k++)
            out[k] = static_cast<float>(out[k] / n);
    }
    if (rotation && !out[0] && !out[1] && !out[2] && !out[3])
        return false;
    for (std::size_t k = 0; k < size; k++)
        dest.v[offset + k] = out[k];
    return true;
}
} // namespace wild::animation
