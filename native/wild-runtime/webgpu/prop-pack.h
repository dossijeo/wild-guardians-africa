#pragma once
#include "../world-shadow-policy.h"
#include "../world-geometry-plan.h"
#include "../world-geometry-pack.h"
#include "../world-mesh-pack.h"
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
    float reach = 0;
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
        wgl::Directory table;
        if (!table.inspect(data, bytes, geometryOffset)) return false;
        std::vector<wgl::ImageSpan> all(table.textures);
        for (size_t i = 0; i < all.size(); ++i)
            if (!table.image(data, i, all[i], [&](uint32_t off) { return data + off; })) return false;
        std::vector<PropMesh> found(requested.size());
        std::vector<bool> seen(requested.size(), false);
        std::vector<std::string> names;
        names.reserve(table.meshes);
        std::vector<PropTexture> outTex;
        for (unsigned i = 0; i < table.meshes; i++) {
            wgl::MeshSpan row;
            if (!table.mesh(data, i, row)) return false;
            const std::string name(row.name);
            if (std::find(names.begin(), names.end(), name) != names.end()) return false;
            names.push_back(name);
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
            // Placement pages have no meshlet directory. Measure their local
            // bounding sphere while validating the packed xyz stream.
            float radius2 = 0;
            for (size_t j = 0; j < row.vertices; ++j) {
                float v[8];
                std::memcpy(v, data + row.vertexOffset + j * sizeof(v), sizeof(v));
                for (float f : v)
                    if (!std::isfinite(f)) return false;
                radius2 = std::max(radius2, v[0]*v[0] + v[1]*v[1] + v[2]*v[2]);
            }
            if (!row.validIndices(data)) return false;
            const auto &t = all[row.texture];
            unsigned tex = 0;
            for (; tex < outTex.size(); tex++)
                if (outTex[tex].width == t.w && outTex[tex].height == t.h && outTex[tex].bc7 == t.bc7 &&
                    !std::memcmp(outTex[tex].pixels, data + t.offset, t.bytes))
                    break;
            if (tex == outTex.size())
                outTex.push_back({data + t.offset, t.w, t.h, t.bc7});
            found[slot] = {data + row.vertexOffset, row.vertices, data + row.indexOffset, row.indices,
                           tex, render::staticCaster(name), std::sqrt(radius2)};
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
// WGL views and compatible WVG indices borrow the caller's page through
// queue submission. No reference into this staging page may be cached.
inline bool propPage(const uint8_t *data, size_t bytes, unsigned first,
                     std::vector<PropMesh> &meshes, std::vector<PropTexture> &textures,
                     std::vector<geometry::Payload> &payloads,
                     const std::vector<std::string> *names = nullptr) {
    if (!data || bytes < 24 || bytes > 48u*1024*1024) return false;
    uint32_t slots, offset;
    std::memcpy(&slots, data + 8, 4);
    std::memcpy(&offset, data + 20, 4);
    std::vector<PropMesh> views;
    std::vector<PropTexture> images;
    if (!offset || offset > bytes) return false;
    if (names) {
        if (names->size() != slots || !namedPackImpl(data, bytes, *names, views, images, false, offset))
            return false;
    } else if (!propPack(data, bytes, views, images, first, slots, offset)) return false;
    try {
        world_pack::MemoryRange memory(data + offset, bytes - offset);
        std::istream stream(&memory);
        world_pack::Reader reader(stream, memory);
        std::vector<geometry::Payload> records;
        records.reserve(slots);
        for (auto &mesh : views) {
            records.push_back(reader.initial(static_cast<const uint8_t *>(mesh.vertices), mesh.vertexCount,
                                             static_cast<const uint8_t *>(mesh.indices), mesh.indexCount).payload);
            if (names) mesh.reach = render::geometry_plan::meshReach(records.back().records);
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
