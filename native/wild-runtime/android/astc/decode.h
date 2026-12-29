#pragma once
#include <astcenc.h>
#include <array>
#include <cstring>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::texture {
inline void decodeAstc(const uint8_t *src, Level level, uint8_t *dst) {
    // Tiny CPU reads for facial markings share a per-thread decoder. Devices
    // without ASTC use the same path for a whole base level.
    using Decoder = std::unique_ptr<astcenc_context, decltype(&astcenc_context_free)>;
    thread_local Decoder decoder(nullptr, astcenc_context_free);
    thread_local uint32_t previous = 0;
    if (!decoder || previous != level.block) {
        astcenc_config cfg{};
        astcenc_context *ctx = nullptr;
        if (astcenc_config_init(ASTCENC_PRF_LDR, level.block, level.block, 1, 0,
                                ASTCENC_FLG_DECOMPRESS_ONLY, &cfg) ||
            astcenc_context_alloc(&cfg, 1, &ctx, nullptr))
            throw std::runtime_error("ASTC decoder initialization failed");
        decoder.reset(ctx);
        previous = level.block;
    }
    void *slice = dst;
    astcenc_image output{level.width, level.height, 1, ASTCENC_TYPE_U8, &slice};
    const astcenc_swizzle rgba{ASTCENC_SWZ_R, ASTCENC_SWZ_G, ASTCENC_SWZ_B, ASTCENC_SWZ_A};
    if (astcenc_decompress_image(decoder.get(), src, level.bytes(), &output, &rgba, 0) ||
        astcenc_decompress_reset(decoder.get()))
        throw std::runtime_error("Invalid ASTC image");
}
inline std::vector<uint8_t> expandAstc(const uint8_t *src, Level level) {
    std::vector<uint8_t> out(size_t(level.width) * level.height * 4);
    decodeAstc(src, level, out.data());
    return out;
}
inline void sampleAstc(const uint8_t *src, Level level, unsigned x, unsigned y, uint8_t *rgb) {
    const unsigned k = level.block;
    std::array<uint8_t, 6 * 6 * 4> pixels;
    if (k < 4 || k > 6) throw std::runtime_error("Invalid ASTC block size");
    decodeAstc(src + (y / k) * level.row() + (x / k) * 16, {k, k, k}, pixels.data());
    std::memcpy(rgb, pixels.data() + ((y % k) * k + x % k) * 4, 3);
}
} // namespace wild::texture
