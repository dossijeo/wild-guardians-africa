#pragma once
#include <cstdint>

namespace wild::texture {
// Square linear UNORM8. The next level may reuse the beginning of the source.
// Average before encoding so small mips do not accumulate block errors.
inline void reduceSquare(const uint8_t *pixels, unsigned side, uint8_t *out) {
    for (unsigned y = 0; y + 1 < side; y += 2)
        for (unsigned x = 0; x + 1 < side; x += 2) {
            const auto *p = pixels + 4 * (y * side + x);
            for (unsigned c = 0; c < 4; ++c)
                *out++ = uint8_t((p[c] + p[c + 4] + p[c + side * 4] + p[c + side * 4 + 4] + 2) / 4);
        }
}
} // namespace wild::texture
