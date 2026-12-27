#pragma once
#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <vector>

namespace wild::audio {
constexpr int rate = 48000;
struct Clip {
    int channels = 0;
    std::vector<uint8_t> data;
    size_t frames() const { return channels ? data.size() / (2 * channels) : 0; }
};

// A single Ogg logical stream per asset. libopusfile handles pre-skip, output
// gain and end trimming. Limit both the input and decoded duration before
// allocating the PCM buffer. Call on the preparation thread, never the mixer.
Clip decode(const std::filesystem::path &asset, unsigned seconds, bool mono = false);
Clip decodeBytes(const uint8_t *data, size_t size, unsigned seconds, bool mono = false);
} // namespace wild::audio
