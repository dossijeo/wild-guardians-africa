#include <astcenc.h>
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif

// The caller supplies RGBA8 levels in largest-to-smallest order.
int main(int argc, char **argv) {
    if (argc != 6) return 1;
    unsigned w = std::atoi(argv[1]), h = std::atoi(argv[2]), k = std::atoi(argv[3]);
    const bool color = std::atoi(argv[4]) != 0, mips = std::atoi(argv[5]) != 0;
    if (!w || !h || w > 8192 || h > 8192 || k < 4 || k > 6) return 1;
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    const auto profile = color ? ASTCENC_PRF_LDR_SRGB : ASTCENC_PRF_LDR;
    astcenc_config config{};
    if (astcenc_config_init(profile, k, k, 1, ASTCENC_PRE_FAST, 0, &config)) return 2;
    constexpr unsigned threads = 4;
    astcenc_context *context = nullptr;
    if (astcenc_context_alloc(&config, threads, &context, nullptr)) return 3;
    const astcenc_swizzle rgba{ASTCENC_SWZ_R, ASTCENC_SWZ_G, ASTCENC_SWZ_B, ASTCENC_SWZ_A};
    for (;;) {
        std::vector<uint8_t> pixels(size_t(w) * h * 4);
        std::vector<uint8_t> blocks(size_t((w + k - 1) / k) * ((h + k - 1) / k) * 16);
        if (std::fread(pixels.data(), 1, pixels.size(), stdin) != pixels.size()) return 4;
        void *slice = pixels.data();
        astcenc_image image{w, h, 1, ASTCENC_TYPE_U8, &slice};
        std::atomic<bool> failed{false};
        auto encode = [&](unsigned i) {
            if (astcenc_compress_image(context, &image, &rgba, blocks.data(), blocks.size(), i))
                failed = true;
        };
        std::vector<std::thread> pool;
        for (unsigned i = 1; i < threads; ++i) pool.emplace_back(encode, i);
        encode(0);
        for (auto &worker : pool) worker.join();
        if (failed || std::fwrite(blocks.data(), 1, blocks.size(), stdout) != blocks.size()) return 5;
        if (!mips || (w == 1 && h == 1)) break;
        w = std::max(1u, w / 2);
        h = std::max(1u, h / 2);
        if (astcenc_compress_reset(context)) return 6;
    }
    astcenc_context_free(context);
    return std::fgetc(stdin) == EOF ? 0 : 7;
}
