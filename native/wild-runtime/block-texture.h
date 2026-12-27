#pragma once
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <vector>

// The device path never expands an atlas. CPU readers can sample one block
// (e.g. a material painted on the face) or recover level zero on non-BC GPUs.
#define BCDECDEF static inline
#define BCDEC_IMPLEMENTATION
#include "third_party/bcdec/bcdec.h"
#undef BCDEC_IMPLEMENTATION
#undef BCDECDEF

namespace wild::texture {
struct Level {
    uint32_t width, height;
    size_t row() const { return size_t((width + 3) / 4) * 16; }
    uint32_t rows() const { return (height + 3) / 4; }
    size_t bytes() const { return row() * rows(); }
    bool last() const { return width == 1 && height == 1; }
    Level next() const { return {std::max(1u, width / 2), std::max(1u, height / 2)}; }
    size_t chain() const {
        size_t n = 0;
        for (Level l = *this;; l = l.next()) {
            n += l.bytes();
            if (l.last()) return n;
        }
    }
};

inline void sample(const uint8_t *blocks, Level l, uint32_t x, uint32_t y, uint8_t *rgb) {
    uint8_t pixels[64];
    bcdec_bc7(blocks + (y / 4) * l.row() + (x / 4) * 16, pixels, 16);
    std::memcpy(rgb, pixels + (y % 4) * 16 + (x % 4) * 4, 3);
}
inline std::vector<uint8_t> expand(const uint8_t *blocks, Level l) {
    std::vector<uint8_t> rgba(size_t(l.width) * l.height * 4);
    for (uint32_t y = 0; y < l.height; y += 4)
        for (uint32_t x = 0; x < l.width; x += 4, blocks += 16) {
            uint8_t *dst = rgba.data() + (size_t(y) * l.width + x) * 4;
            if (x + 4 <= l.width && y + 4 <= l.height)
                bcdec_bc7(blocks, dst, int(l.width * 4));
            else {
                uint8_t pixels[64];
                bcdec_bc7(blocks, pixels, 16);
                for (uint32_t r = 0; r < std::min(4u, l.height - y); ++r)
                    std::memcpy(dst + r * l.width * 4, pixels + r * 16, std::min(4u, l.width - x) * 4);
            }
        }
    return rgba;
}
} // namespace wild::texture
