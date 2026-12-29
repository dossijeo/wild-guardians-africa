#pragma once
#include "block-texture.h"
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <string_view>

namespace wild::wgl {
inline uint32_t word(const uint8_t *p) {
    return uint32_t(p[0]) | uint32_t(p[1]) << 8 | uint32_t(p[2]) << 16 | uint32_t(p[3]) << 24;
}

struct MeshSpan {
    std::string_view name;
    uint32_t texture, vertices, indices, vertexOffset, indexOffset;
    const uint8_t *bounds;
    bool validIndices(const uint8_t *data) const {
        for (size_t j = 0; j < indices; ++j)
            if (word(data + indexOffset + j * 4) >= vertices) return false;
        return true;
    }
};
struct ImageSpan {
    uint32_t w, h, offset, bytes;
    bool bc7 = false;
    uint32_t astc = 0;
};

// Only the first 24 bytes are needed to size a directory read. Mesh names and
// bounds borrow that directory, never the temporary buffer used for texture tags.
struct Directory {
    uint32_t meshes = 0, textures = 0, extra = 0;
    size_t header = 0, limit = 0;

    bool inspect(const uint8_t *data, size_t size, size_t geometryOffset = 0) {
        if (!data || size < 24 || size > (256u << 20) || std::memcmp(data, "WGL1", 4) ||
            word(data + 4) != 1 || word(data + 16) != size) return false;
        meshes = word(data + 8);
        textures = word(data + 12);
        extra = word(data + 20);
        if (meshes > 2000 || textures > 256) return false;
        // A lab uses the last word as a studio index. Only transport pages
        // carry a WVG section following the source geometry.
        if (geometryOffset && (geometryOffset != extra || geometryOffset >= size)) return false;
        limit = geometryOffset ? geometryOffset : size;
        header = 24 + size_t(meshes) * 96 + size_t(textures) * 16;
        return header <= limit;
    }

    bool mesh(const uint8_t *data, size_t i, MeshSpan &out) const {
        if (i >= meshes) return false;
        const auto *p = data + 24 + i * 96;
        const auto *end = static_cast<const uint8_t *>(std::memchr(p, 0, 48));
        if (!end || end == p) return false;
        out = {{reinterpret_cast<const char *>(p), size_t(end - p)}, word(p + 48), word(p + 52),
               word(p + 56), word(p + 60), word(p + 64), p + 68};
        return out.texture < textures && out.vertices && out.vertices <= 2000000 &&
               out.indices && out.indices <= 6000000 && !(out.indices % 3) &&
               out.vertexOffset >= header && out.indexOffset >= header &&
               uint64_t(out.vertexOffset) + uint64_t(out.vertices) * 32 <= limit &&
               uint64_t(out.indexOffset) + uint64_t(out.indices) * 4 <= limit;
    }

    template<class ReadTag>
    bool image(const uint8_t *data, size_t i, ImageSpan &out, ReadTag read) const {
        if (i >= textures) return false;
        const auto *p = data + 24 + size_t(meshes) * 96 + i * 16;
        out = {word(p), word(p + 4), word(p + 8), word(p + 12)};
#ifdef WILD_ASTC_TEXTURES
        if (out.w && out.h && out.w <= 2048 && out.h <= 2048 && out.offset >= header &&
            out.bytes >= texture::worldHeader && uint64_t(out.offset) + out.bytes <= limit) {
            const auto *tag = read(out.offset);
            if (tag && (!std::memcmp(tag, "AS6M", 4) || !std::memcmp(tag, "AS4M", 4))) {
                out.astc = tag[2] - '0';
                out.offset += uint32_t(texture::worldHeader);
                out.bytes -= uint32_t(texture::worldHeader);
                return out.bytes == texture::Level{out.w, out.h, out.astc}.chain();
            }
        }
#endif
        return texture::worldSpan({out.w, out.h}, header, limit, out.offset, out.bytes, out.bc7, read);
    }

    bool rgba(const uint8_t *data, size_t i, ImageSpan &out) const {
        return image(data, i, out, [&](uint32_t off) { return data + off; }) &&
               !out.bc7 && !out.astc && out.w <= 1024 && out.h <= 1024;
    }
};
} // namespace wild::wgl
