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
    uint32_t block = 4;
    size_t row() const { return size_t((width + block - 1) / block) * 16; }
    uint32_t rows() const { return (height + block - 1) / block; }
    size_t bytes() const { return row() * rows(); }
    bool supportsBlocks(bool deviceBC) const { return deviceBC && !(width % 4 || height % 4); }
    uint32_t levels() const {
        uint32_t count = 1;
        for (auto size = std::max(width, height); size > 1; size >>= 1) ++count;
        return count;
    }
    bool last() const { return width == 1 && height == 1; }
    Level next() const { return {std::max(1u, width / 2), std::max(1u, height / 2), block}; }
    size_t chain() const {
        size_t n = 0;
        for (Level l = *this;; l = l.next()) {
            n += l.bytes();
            if (l.last()) return n;
        }
    }
};

// WGL texture payloads start with BC7M and the SHA-256 of the source RGBA.
constexpr size_t worldHeader = 4 + 32;
// Read only the tag on disk, or borrow it directly from the received page.
// Keep raw legacy spans intact. The returned offsets exclude the BC7M header.
template<class ReadTag>
inline bool worldSpan(Level surface, size_t header, uint64_t size, uint32_t &offset, uint32_t &bytes,
                      bool &blocks, ReadTag readTag) {
    const auto w = surface.width, h = surface.height;
    if (!w || !h || w > 2048 || h > 2048 || offset < header || uint64_t(offset) + bytes > size)
        return false;
    blocks = w * h * 4 != bytes;
    if (!blocks) return true;
    if (bytes != worldHeader + surface.chain() || offset > UINT32_MAX - worldHeader)
        return false;
    const auto *tag = readTag(offset);
    if (!tag || std::memcmp(tag, "BC7M", 4)) return false;
    offset += uint32_t(worldHeader);
    bytes -= uint32_t(worldHeader);
    return true;
}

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
#ifdef WILD_ASTC_TEXTURES
#include "android/astc/decode.h"
#endif
