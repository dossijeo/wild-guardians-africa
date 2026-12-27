// Build tool for square, power-of-two world atlases. Input is the exact
// post-resize RGBA8_UNORM surface, output is a full BC7 chain, largest first.
#include "rgba-mip.h"
#include <bc7enc.h>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    const auto size = std::strtoul(argv[1], nullptr, 10);
    if (size < 4 || size > 2048 || (size & (size - 1))) return 1;
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    std::vector<unsigned char> image(size * size * 4);
    if (std::fread(image.data(), 1, image.size(), stdin) != image.size()) return 2;
    bc7enc_compress_block_init();
    bc7enc_compress_block_params params;
    bc7enc_compress_block_params_init(&params);
    bc7enc_compress_block_params_init_linear_weights(&params);
    std::vector<unsigned char> row(size * 4);
    for (unsigned w = unsigned(size); w; w >>= 1) {
        for (unsigned y = 0; y < w; y += 4) {
            for (unsigned x = 0; x < w; x += 4) {
                unsigned char pixels[64];
                for (unsigned j = 0; j < 4; ++j) {
                    const auto *src = image.data() + (std::min(w - 1, y + j) * w + x) * 4;
                    if (w >= 4)
                        std::memcpy(pixels + j * 16, src, 16);
                    else
                        for (unsigned i = 0; i < 4; ++i)
                            std::memcpy(pixels + j * 16 + i * 4, src + std::min(w - 1, i) * 4, 4);
                }
                bc7enc_compress_block(row.data() + x * 4, pixels, &params);
            }
            const auto bytes = std::max(w, 4u) * 4;
            if (std::fwrite(row.data(), 1, bytes, stdout) != bytes) return 3;
        }
        wild::texture::reduceSquare(image.data(), w, image.data());
    }
    return std::fflush(stdout) == 0 ? 0 : 4;
}
