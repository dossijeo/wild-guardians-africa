#include "clip.h"
#include "../resources/layout.h"
#include <opusfile.h>
#include <array>
#include <cstring>
#include <memory>
#include <stdexcept>

namespace wild::audio {
Clip decode(const std::filesystem::path &asset, unsigned seconds, bool mono) {
    auto input = resource::locate(asset).stream(true);
    const auto length = input.tellg();
    if (length <= 0 || length > 16 * 1024 * 1024)
        throw std::runtime_error("Invalid Opus asset size");
    std::vector<unsigned char> bytes(static_cast<size_t>(length));
    if (!input.seekg(0).read(reinterpret_cast<char *>(bytes.data()), length))
        throw std::runtime_error("Truncated Opus asset");
    return decodeBytes(bytes.data(), bytes.size(), seconds, mono);
}

Clip decodeBytes(const uint8_t *data, size_t size, unsigned seconds, bool mono) {
    if (!data || !size || size > 16 * 1024 * 1024) throw std::runtime_error("Invalid Opus span");
    using Stream = std::unique_ptr<OggOpusFile, decltype(&op_free)>;
    Stream stream(op_open_memory(data, size, nullptr), op_free);
    if (!stream || op_link_count(stream.get()) != 1)
        throw std::runtime_error("Invalid Opus stream");
    const int channels = op_channel_count(stream.get(), 0);
    const int64_t total = op_pcm_total(stream.get(), 0);
    if ((channels != 1 && channels != 2) || total <= 0 || total > int64_t(seconds) * rate ||
        total > 64 * 1024 * 1024 / (channels * 2))
        throw std::runtime_error("Unsupported Opus channels or duration");
    // Avoid adding independent dither at every score window boundary.
    op_set_dither_enabled(stream.get(), 0);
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
