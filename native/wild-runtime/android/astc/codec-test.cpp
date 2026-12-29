#ifdef NDEBUG
#undef NDEBUG
#endif
#include "../../world-mesh-pack.h"
#include <cassert>
#include <cstdio>
#include <cstdlib>

int main() {
    using namespace wild::texture;
    for (uint32_t k : {4u, 5u, 6u, 4u}) {
        // Odd dimensions exercise partial blocks in both axes. Single-texel
        // access is used for actor markings even when the GPU supports ASTC.
        const Level surface{23, 19, k};
        std::vector<uint8_t> pixels(surface.width * surface.height * 4);
        for (size_t i = 0; i < pixels.size(); i += 4) {
            pixels[i] = uint8_t(i / 4 % surface.width * 10);
            pixels[i + 1] = uint8_t(i / 4 / surface.width * 12);
            pixels[i + 2] = 128;
            pixels[i + 3] = 255;
        }
        astcenc_config config{};
        assert(!astcenc_config_init(ASTCENC_PRF_LDR, k, k, 1, ASTCENC_PRE_FAST, 0, &config));
        astcenc_context *encoder = nullptr;
        assert(!astcenc_context_alloc(&config, 1, &encoder, nullptr));
        std::vector<uint8_t> blocks(surface.bytes());
        void *slice = pixels.data();
        astcenc_image input{surface.width, surface.height, 1, ASTCENC_TYPE_U8, &slice};
        const astcenc_swizzle rgba{ASTCENC_SWZ_R, ASTCENC_SWZ_G, ASTCENC_SWZ_B, ASTCENC_SWZ_A};
        assert(!astcenc_compress_image(encoder, &input, &rgba, blocks.data(), blocks.size(), 0));
        astcenc_context_free(encoder);
        const auto decoded = expandAstc(blocks.data(), surface);
        assert(decoded.size() == pixels.size());
        for (unsigned y = 0; y < surface.height; ++y) {
            for (unsigned x = 0; x < surface.width; ++x) {
                uint8_t rgb[3];
                sampleAstc(blocks.data(), surface, x, y, rgb);
                const auto p = (y * surface.width + x) * 4;
                assert(!std::memcmp(rgb, decoded.data() + p, 3));
                for (unsigned j = 0; j < 4; ++j)
                    assert(std::abs(int(decoded[p + j]) - pixels[p + j]) < 32);
            }
        }
        if (k == 5) continue; // Only the other two footprints occur in WGL.
        wild::wgl::Directory table{0, 1, 0, 40, 76 + surface.chain()};
        std::vector<uint8_t> source(table.limit);
        const auto word = [&](size_t p, uint32_t v) {
            for (unsigned i = 0; i < 4; ++i) source[p + i] = uint8_t(v >> (8 * i));
        };
        word(24, surface.width);
        word(28, surface.height);
        word(32, 40);
        word(36, uint32_t(table.limit - 40));
        std::memcpy(source.data() + 40, k == 4 ? "AS4M" : "AS6M", 4);
        wild::wgl::ImageSpan image{};
        auto parse = [&] {
            return table.image(source.data(), 0, image, [&](uint32_t p) { return source.data() + p; });
        };
        assert(parse() && image.astc == k && !image.bc7 && image.offset == 76 && image.bytes == surface.chain());
        --table.limit;
        assert(!parse());
        ++table.limit;
        source[42] = '7';
        assert(!parse());
    }
    std::puts("ASTC 4/5/6 partial blocks, CPU samples, WGL spans OK");
}
