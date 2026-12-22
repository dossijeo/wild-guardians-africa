#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <vector>

namespace gameplay_wrap {
constexpr uint64_t rate = 48000, maxFade = rate * 4;
struct Range {
    uint64_t start, end;
};
struct Slice {
    size_t window;
    uint64_t offset, frames;
};
struct Plan {
    uint64_t duration, fadeStart, fadeFrames;
    std::vector<Slice> tail, head;
};
inline std::vector<Slice> slices(const std::vector<Range> &windows, uint64_t begin, uint64_t end) {
    std::vector<Slice> out;
    for (size_t i = 0; i < windows.size() && begin < end; ++i) {
        const auto &w = windows[i];
        if (begin >= w.end || end <= w.start)
            continue;
        const auto a = std::max(begin, w.start), b = std::min(end, w.end);
        out.push_back({i, a - w.start, b - a});
        begin = b;
    }
    if (begin != end)
        throw std::runtime_error("incomplete wrap coverage");
    return out;
}
// Web MusicTransport.spliceFor: min(4,max(.25,finalSectionDuration-.2)).
// Round once to the nearest 48 kHz sample; layout ends are exclusive.
inline Plan plan(const std::vector<Range> &windows, double finalSectionStart, double finalSectionEnd) {
    if (windows.empty() || windows.size() > 128 || windows[0].start != 0 ||
        !std::isfinite(finalSectionStart) || !std::isfinite(finalSectionEnd) || finalSectionStart < 0 ||
        finalSectionEnd <= finalSectionStart)
        throw std::invalid_argument("invalid wrap layout");
    uint64_t end = 0;
    for (auto w : windows) {
        if (w.start != end || w.end <= w.start || w.end - w.start > rate * 7)
            throw std::invalid_argument("noncontiguous layout");
        end = w.end;
    }
    const double rawEnd = finalSectionEnd * rate;
    if (rawEnd > double(end) + 1 || uint64_t(std::llround(rawEnd)) != end)
        throw std::invalid_argument("section does not end at duration");
    const auto frames =
        uint64_t(std::llround(std::min(4., std::max(.25, finalSectionEnd - finalSectionStart - .2)) * rate));
    if (!frames || frames > end || frames > maxFade)
        throw std::invalid_argument("fade exceeds package");
    return {end, end - frames, frames, slices(windows, end - frames, end), slices(windows, 0, frames)};
}
// Worker only: arrays are pre-mixed interleaved S16 at the same sample rate.
// Matches two linear WebAudio deck envelopes; no normalization is introduced.
inline std::vector<int16_t> blend(const std::vector<int16_t> &tail, const std::vector<int16_t> &head) {
    if (tail.empty() || tail.size() != head.size() || tail.size() % 2 || tail.size() > maxFade * 2)
        throw std::invalid_argument("invalid fade PCM");
    const size_t frames = tail.size() / 2;
    std::vector<int16_t> out(tail.size());
    for (size_t i = 0; i < frames; ++i) {
        const double a = double(i) / double(frames);
        for (size_t c = 0; c < 2; ++c) {
            const auto n = i * 2 + c;
            const double v = tail[n] * (1 - a) + head[n] * a;
            out[n] = int16_t(std::lround(std::clamp(v, -32768., 32767.)));
        }
    }
    return out;
}
} // namespace gameplay_wrap
