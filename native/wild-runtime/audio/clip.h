#pragma once
#include "../resources/layout.h"
#include <opusfile.h>
#include <array>
#include <cstdint>
#include <cstring>
#include <memory>
#include <stdexcept>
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
inline Clip decode(const std::filesystem::path &asset, unsigned seconds, bool mono = false) {
    auto input = resource::locate(asset).stream(true);
    const auto length = input.tellg();
    if (length <= 0 || length > 16 * 1024 * 1024)
        throw std::runtime_error("Invalid Opus asset size");
    std::vector<unsigned char> bytes(static_cast<size_t>(length));
    if (!input.seekg(0).read(reinterpret_cast<char *>(bytes.data()), length))
        throw std::runtime_error("Truncated Opus asset");
    using Stream = std::unique_ptr<OggOpusFile, decltype(&op_free)>;
    Stream stream(op_open_memory(bytes.data(), bytes.size(), nullptr), op_free);
    if (!stream || op_link_count(stream.get()) != 1)
        throw std::runtime_error("Invalid Opus stream");
    const int channels = op_channel_count(stream.get(), 0);
    const int64_t total = op_pcm_total(stream.get(), 0);
    if ((channels != 1 && channels != 2) || total <= 0 || total > int64_t(seconds) * rate ||
        total > 64 * 1024 * 1024 / (channels * 2))
        throw std::runtime_error("Unsupported Opus channels or duration");
    Clip clip;
    clip.channels = mono ? 1 : channels;
    clip.data.resize(size_t(total) * clip.channels * 2);
    std::array<opus_int16, 5760 * 2> pcm;
    size_t cursor = 0;
    for (;;) {
        const int n = op_read(stream.get(), pcm.data(), int(pcm.size()), nullptr);
        if (!n) break;
        if (n < 0 || size_t(n) > size_t(total) - cursor)
            throw std::runtime_error("Invalid Opus packet");
        if (mono && channels == 2)
            for (int i = 0; i < n; ++i)
                pcm[i] = opus_int16((int(pcm[2*i]) + pcm[2*i+1]) / 2);
        std::memcpy(clip.data.data() + cursor * clip.channels * 2, pcm.data(), size_t(n) * clip.channels * 2);
        cursor += size_t(n);
    }
    if (cursor != size_t(total)) throw std::runtime_error("Incomplete Opus audio");
    return clip;
}
} // namespace wild::audio
