#include "clip.h"
#include "track-sample.h"
#include <cmath>
#include <stdexcept>
#include <utility>

namespace wild::animation {
Clip::Clip(std::size_t bones, std::vector<Track> tracks, std::vector<float> commonTimes)
    : bones_(bones), tracks_(std::move(tracks)), commonTimes_(std::move(commonTimes)) {
    if (!bones_)
        throw std::invalid_argument("Clip needs bones");
    if (!commonTimes_.empty() && tracks_.empty())
        throw std::invalid_argument("Timeline without tracks");
    for (std::size_t i = 0; i < tracks_.size(); ++i) {
        const auto &t = tracks_[i];
        if (!commonTimes_.empty() && !t.times.empty())
            throw std::invalid_argument("Ambiguous timeline");
        const auto &times = commonTimes_.empty() ? t.times : commonTimes_;
        const std::size_t width = t.channel == Channel::Rotation                                       ? 4
                                  : (t.channel == Channel::Translation || t.channel == Channel::Scale) ? 3
                                                                                                       : 0;
        if (!width || t.bone >= bones_ || times.empty() || t.values.size() / width != times.size() ||
            t.values.size() % width)
            throw std::invalid_argument("Invalid track dimensions");
        for (std::size_t j = 0; j < i; ++j)
            if (tracks_[j].bone == t.bone && tracks_[j].channel == t.channel)
                throw std::invalid_argument("Duplicate track");
        for (std::size_t j = 0; j < times.size(); ++j)
            if (!std::isfinite(times[j]) || times[j] < 0 || (j && times[j] <= times[j - 1]))
                throw std::invalid_argument("Invalid track times");
        for (float v : t.values)
            if (!std::isfinite(v))
                throw std::invalid_argument("Invalid track values");
        if (times.back() > duration_)
            duration_ = times.back();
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
    const auto shared = commonTimes_.empty() ? 0 : upperKey(commonTimes_, time);
    for (const auto &track : tracks_)
        if (!sampleTrack(track, time, commonTimes_.empty() ? track.times : commonTimes_,
                         commonTimes_.empty() ? upperKey(track.times, time) : shared, out[track.bone]))
            return false;
    return true;
}
} // namespace wild::animation
