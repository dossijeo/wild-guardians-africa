#pragma once
#include "clip.h"
#include "../resources/layout.h"
#include <cstring>
#include <stdexcept>
#include <string>

namespace music_window {
struct Range {
    uint64_t startByte, endByte, firstSample, startSample, endSample;
    size_t track, window;
    uint64_t decodedSamples;
};

// Worker only. Both the WRS directory and the timing manifest must agree on
// the exact byte range. Browser clients request this same span over HTTP.
inline std::vector<int16_t> decode(const std::filesystem::path &path, const Range &w) {
    if (w.track >= 10 || w.window >= 1000 || w.endByte <= w.startByte ||
        w.endByte - w.startByte > 4u*1024*1024 || w.startSample >= w.endSample ||
        w.firstSample > w.startSample || w.decodedSamples > 8u*48000 ||
        w.endSample - w.firstSample > w.decodedSamples)
        throw std::invalid_argument("Invalid score range");
    const auto key = "s" + std::to_string(w.track) + "-" + std::to_string(1000 + w.window).substr(1) + ".opus";
    auto location = wild::resource::locate(path);
    location.key = key;
    auto file = location.stream();
    const auto region = file.region();
    if (!file || region.start < location.outer.start ||
        w.startByte != uint64_t(region.start - location.outer.start) || w.endByte - w.startByte != uint64_t(region.length))
        throw std::runtime_error("Score range does not match WRS");
    std::vector<uint8_t> bytes(size_t(region.length));
    if (!file.read(reinterpret_cast<char *>(bytes.data()), region.length))
        throw std::runtime_error("Truncated score window");
    const auto clip = wild::audio::decodeBytes(bytes.data(), bytes.size(), 8);
    if (clip.channels != 2 || clip.frames() != w.decodedSamples)
        throw std::runtime_error("Incomplete stereo score window");
    std::vector<int16_t> result(size_t(w.endSample - w.startSample) * 2);
    std::memcpy(result.data(), clip.data.data() + size_t(w.startSample - w.firstSample)*4, result.size()*2);
    return result;
}
} // namespace music_window
