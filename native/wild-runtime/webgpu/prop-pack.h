#pragma once
#include "../world-shadow-policy.h"
#include "../world-geometry-pack.h"
#include "../block-texture.h"
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <cmath>
#include <string>
#include <vector>
#include <array>
#include <limits>
#include <algorithm>
namespace wild::webgpu {
struct PropMesh {
    const void *vertices;
    unsigned vertexCount;
    const void *indices;
    unsigned indexCount, texture;
    bool castsSun = true;
};
struct PropTexture {
    const uint8_t *pixels;
    unsigned width, height;
    bool bc7 = false;
};
inline bool namedPackImpl(const uint8_t *data, size_t bytes, const std::vector<std::string> &requested,
                          std::vector<PropMesh> &meshes, std::vector<PropTexture> &textures,
                          bool strictProps, size_t geometryOffset = 0) {
    try {
        if (requested.empty() || requested.size() > 2000)
            return false;
        for (size_t i = 0; i < requested.size(); ++i)
            if (requested[i].empty() || requested[i].size() >= 48 ||
                requested[i].find('\0') != std::string::npos ||
                std::find(requested.begin(), requested.begin() + i, requested[i]) != requested.begin() + i)
                return false;
        if (!data || bytes < 24 || bytes > 256u * 1024u * 1024u || std::memcmp(data, "WGL1", 4))
            return false;
        auto u = [&](size_t p) {
            return uint32_t(data[p]) | (uint32_t(data[p + 1]) << 8) | (uint32_t(data[p + 2]) << 16) |
                   (uint32_t(data[p + 3]) << 24);
        };
        if (u(4) != 1 || u(16) != bytes)
            return false;
        // Keep all texture, vertex and source-index spans inside the WGL section.
        if (geometryOffset) {
            if (geometryOffset < 24 || geometryOffset >= bytes || geometryOffset != u(20))
                return false;
            bytes = geometryOffset;
        }
        const uint32_t count = u(8), tn = u(12);
        if (count > 2000 || tn > 256)
            return false;
        const size_t header = 24 + size_t(count) * 96 + size_t(tn) * 16;
        if (header > bytes)
            return false;
        struct Tex {
            unsigned w, h, off, n;
            bool bc7 = false;
        };
        std::vector<Tex> all;
        all.reserve(tn);
        for (unsigned i = 0; i < tn; i++) {
            size_t p = 24 + size_t(count) * 96 + size_t(i) * 16;
            Tex t{u(p), u(p + 4), u(p + 8), u(p + 12)};
            if (!texture::worldSpan({t.w, t.h}, header, bytes, t.off, t.n, t.bc7,
                                    [&](unsigned off) { return data + off; }))
                return false;
            all.push_back(t);
        }
        std::vector<PropMesh> found(requested.size());
        std::vector<bool> seen(requested.size(), false);
        std::vector<std::string> names;
        names.reserve(count);
        std::vector<PropTexture> outTex;
        for (unsigned i = 0; i < count; i++) {
            size_t p = 24 + size_t(i) * 96, len = 0;
            while (len < 48 && data[p + len])
                len++;
            if (!len || len == 48)
                return false;
            std::string name(reinterpret_cast<const char *>(data + p), len);
            for (const auto &old : names)
                if (old == name)
                    return false;
            names.push_back(name);
            unsigned tid = u(p + 48), vc = u(p + 52), ic = u(p + 56), vo = u(p + 60), io = u(p + 64);
            if (tid >= tn || !vc || vc > 2000000 || !ic || ic > 6000000 || ic % 3 || vo < header ||
                io < header || uint64_t(vo) + uint64_t(vc) * 32 > bytes ||
                uint64_t(io) + uint64_t(ic) * 4 > bytes)
                return false;
            if (strictProps && name.rfind("prop:", 0) == 0) {
                auto suffix = name.substr(5);
                if (suffix.empty() || suffix.size() > 2 || (suffix.size() > 1 && suffix[0] == '0'))
                    return false;
                unsigned number = 0;
                for (char c : suffix) {
                    if (c < '0' || c > '9')
                        return false;
                    number = number * 10 + unsigned(c - '0');
                }
                if (number >= 20)
                    return false;
            }
            auto selected = std::find(requested.begin(), requested.end(), name);
            if (selected == requested.end())
                continue;
            const size_t slot = size_t(selected - requested.begin());
            if (seen[slot])
                return false;
            seen[slot] = true;
            for (size_t j = 0; j < size_t(vc) * 8; j++) {
                uint32_t bits = u(size_t(vo) + j * 4);
                float f;
                std::memcpy(&f, &bits, 4);
                if (!std::isfinite(f))
                    return false;
            }
            for (size_t j = 0; j < ic; j++)
                if (u(size_t(io) + j * 4) >= vc)
                    return false;
            const auto &t = all[tid];
            unsigned tex = 0;
            for (; tex < outTex.size(); tex++)
                if (outTex[tex].width == t.w && outTex[tex].height == t.h && outTex[tex].bc7 == t.bc7 &&
                    !std::memcmp(outTex[tex].pixels, data + t.off, t.n))
                    break;
            if (tex == outTex.size())
                outTex.push_back({data + t.off, t.w, t.h, t.bc7});
            found[slot] = {data + vo, vc, data + io, ic, tex, render::staticCaster(name)};
        }
        for (bool v : seen)
            if (!v)
                return false;
        meshes.swap(found);
        textures.swap(outTex);
        return true;
    } catch (...) {
        return false;
    }
}
inline bool namedPack(const uint8_t *data, size_t bytes, const std::vector<std::string> &names,
                      std::vector<PropMesh> &meshes, std::vector<PropTexture> &textures) {
    return namedPackImpl(data, bytes, names, meshes, textures, false);
}
inline bool propPack(const uint8_t *data, size_t bytes, std::vector<PropMesh> &meshes,
                     std::vector<PropTexture> &textures, unsigned first = 0, unsigned count = 20, size_t geometryOffset = 0) {
    if (first >= 20 || !count || count > 20 - first) return false;
    try {
        std::vector<std::string> names;
        names.reserve(count);
        for (unsigned i = first; i < first + count; i++)
            names.push_back("prop:" + std::to_string(i));
        return namedPackImpl(data, bytes, names, meshes, textures, true, geometryOffset);
    } catch (...) {
        return false;
    }
}
// Only materialized indices and meshlets survive the upload. WGL pointers
// remain borrowed until the caller submits this page to the graphics API.
inline bool propPage(const uint8_t *data, size_t bytes, unsigned first,
                     std::vector<PropMesh> &meshes, std::vector<PropTexture> &textures,
                     std::vector<geometry::Payload> &payloads) {
    if (!data || bytes < 24 || bytes > 48u*1024*1024) return false;
    uint32_t slots, offset;
    std::memcpy(&slots, data + 8, 4);
    std::memcpy(&offset, data + 20, 4);
    std::vector<PropMesh> views;
    std::vector<PropTexture> images;
    if (!offset || !propPack(data, bytes, views, images, first, slots, offset)) return false;
    try {
        world_pack::MemoryRange memory(data + offset, bytes - offset);
        std::istream stream(&memory);
        world_pack::Reader reader(stream, bytes - offset);
        std::vector<geometry::Payload> records;
        records.reserve(slots);
        for (const auto &mesh : views) {
            const auto id = world_pack::sourceId(static_cast<const uint8_t *>(mesh.vertices), mesh.vertexCount,
                                                 static_cast<const uint8_t *>(mesh.indices), mesh.indexCount);
            auto source = reader.directory(mesh.vertexCount, mesh.indexCount, id);
            records.push_back(source.load(uint32_t(source.directory.pages.size()), stream));
        }
        if (!reader.done()) return false;
        meshes.swap(views);
        textures.swap(images);
        payloads.swap(records);
        return true;
    } catch (const std::exception &) {
        return false;
    }
}
} // namespace wild::webgpu
