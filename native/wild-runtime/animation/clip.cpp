#include "clip.h"
#include "track-sample.h"
#include <cmath>
#include <stdexcept>
#include <utility>

namespace wild::animation {
Clip::Clip(std::size_t bones, std::vector<Track> tracks) : bones_(bones), tracks_(std::move(tracks)) {
    if (!bones_)
        throw std::invalid_argument("Clip needs bones");
    for (std::size_t i = 0; i < tracks_.size(); ++i) {
        const auto &t = tracks_[i];
        const std::size_t width = t.channel == Channel::Rotation                                       ? 4
                                  : (t.channel == Channel::Translation || t.channel == Channel::Scale) ? 3
                                                                                                       : 0;
        if (!width || t.bone >= bones_ || t.times.empty() || t.values.size() / width != t.times.size() ||
            t.values.size() % width)
            throw std::invalid_argument("Invalid track dimensions");
        for (std::size_t j = 0; j < i; ++j)
            if (tracks_[j].bone == t.bone && tracks_[j].channel == t.channel)
                throw std::invalid_argument("Duplicate track");
        for (std::size_t j = 0; j < t.times.size(); ++j)
            if (!std::isfinite(t.times[j]) || t.times[j] < 0 || (j && t.times[j] <= t.times[j - 1]))
                throw std::invalid_argument("Invalid track times");
        for (float v : t.values)
            if (!std::isfinite(v))
                throw std::invalid_argument("Invalid track values");
        if (t.times.back() > duration_)
            duration_ = t.times.back();
    }
}
double Clip::duration() const noexcept { return duration_; }
bool Clip::sample(double time, const motion::Transform *rest, motion::Transform *out,
                  std::size_t count) const noexcept {
    if (!std::isfinite(time) || time < 0 || !rest || !out || rest == out || count < bones_)
        return false;
    for (std::size_t i = 0; i < bones_; ++i)
        for (double v : rest[i].v)
            if (!std::isfinite(v))
                return false;
    for (std::size_t i = 0; i < bones_; ++i)
        out[i] = rest[i];
    for (const auto &track : tracks_)
        if (!sampleTrack(track, time, out[track.bone]))
            return false;
    return true;
}
} // namespace wild::animation
