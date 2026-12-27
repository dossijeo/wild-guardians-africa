#pragma once
#include "geometry/hierarchy.h"
#include <cmath>
#include <cstring>
#include <stdexcept>
#include <ostream>

// WGL adapter. The engine's hierarchy builder has no dependency on this format.
namespace world_pack {
using wild::geometry::Hierarchy;
using wild::geometry::Meshlet;
using wild::geometry::Range;
using wild::geometry::Sphere;

constexpr uint32_t version = 0x31475657; // WVG1, little endian
struct Header {
    uint32_t magic, vertices, leafIndices, sourceId, clusters, elements, pages;
};
struct PageRecord {
    Range clusters, elements;
    uint32_t pinned;
};
static_assert(sizeof(Header) == 28 && sizeof(PageRecord) == 20);

// Keep WVG1 byte ranges stable on disk. The GPU can use a narrower element
// type per binding because both direct and indirect offsets count indices.
inline bool narrowIndices(size_t vertices) { return vertices <= size_t(UINT16_MAX) + 1; }

inline void appendIndices(std::vector<uint8_t> &out, const uint8_t *src, size_t count, size_t vertices) {
    const bool narrow = narrowIndices(vertices);
    const size_t stride = narrow ? 2 : 4;
    if (out.size() > UINT32_MAX-3 || count > (UINT32_MAX-3-out.size())/stride)
        throw std::length_error("Geometry index stream too large");
    const size_t first = out.size();
    // Align the next mesh and the end of the SDL upload, including odd counts.
    out.resize((first + count*stride + 3) & ~size_t(3));
    for (size_t i = 0; i < count; ++i) {
        uint32_t index;
        std::memcpy(&index, src+i*4, 4);
        if (index >= vertices)
            throw std::runtime_error("Geometry index out of bounds");
        if (narrow) {
            const auto v = uint16_t(index);
            std::memcpy(out.data()+first+2*i, &v, 2);
        }
    }
    if (!narrow && count)
        std::memcpy(out.data()+first, src, count*4);
}

inline uint32_t sourceId(const uint8_t *vertices, size_t count, const uint8_t *indices, size_t elements) {
    // Detect a stale resource pair without hashing texture payloads.
    uint32_t id = 2166136261u;
    auto mix = [&](const uint8_t *data, size_t bytes) {
        for (size_t i = 0; i < bytes; i += 4) {
            uint32_t value;
            std::memcpy(&value, data+i, 4);
            id = (id ^ value) * 16777619u;
        }
    };
    mix(vertices, count*32);
    mix(indices, elements*4);
    return id;
}

inline void write(std::ostream &out, const Hierarchy &h, uint32_t vertices, uint32_t leaves, uint32_t id) {
    auto emit = [&](const void *ptr, size_t size) {
        out.write(static_cast<const char *>(ptr), std::streamsize(size));
    };
    Header header{version, vertices, leaves, id, uint32_t(h.meshlets.size()), uint32_t(h.indices.size()),
                  uint32_t(h.pages.size())};
    emit(&header, sizeof(header));
    for (const auto &p : h.pages) {
        PageRecord record{p.meshlets, p.indices, p.pinned ? 1u : 0u};
        emit(&record, sizeof(record));
    }
    emit(h.refinement.data(), h.refinement.size()*4);
    emit(h.meshlets.data(), h.meshlets.size()*sizeof(Meshlet));
    emit(h.indices.data(), h.indices.size()*4);
}

class Reader {
    const std::vector<uint8_t> &data;
    size_t cursor = 0;

    static void require(bool valid) {
        if (!valid) throw std::runtime_error("Invalid or stale WVG1 package");
    }
    void read(void *ptr, size_t bytes) {
        require(bytes <= data.size()-cursor);
        std::memcpy(ptr, data.data()+cursor, bytes);
        cursor += bytes;
    }
    static bool valid(Sphere s) {
        return std::isfinite(s.x) && std::isfinite(s.y) && std::isfinite(s.z) &&
               std::isfinite(s.radius) && s.radius >= 0;
    }

  public:
    explicit Reader(const std::vector<uint8_t> &bytes) : data(bytes) {}
    bool done() const { return cursor == data.size(); }

    // All pages are resident in this host. Leave the directory and refinement
    // table on disk, upload only the validated index stream and cluster records.
    Range append(uint32_t vertices, uint32_t leaves, uint32_t id,
                 std::vector<Meshlet> &clusters, std::vector<uint8_t> &indices) {
        Header h{};
        read(&h, sizeof(h));
        require(h.magic == version && h.vertices == vertices && h.leafIndices == leaves && h.sourceId == id &&
                h.clusters && h.pages && h.pages <= h.clusters && h.elements >= leaves &&
                uint64_t(h.pages)*sizeof(PageRecord) + uint64_t(h.clusters)*(4+sizeof(Meshlet)) +
                    uint64_t(h.elements)*4 <= data.size()-cursor &&
                clusters.size()+uint64_t(h.clusters) <= UINT32_MAX/sizeof(Meshlet) &&
                indices.size()+uint64_t(h.elements)*4 <= UINT32_MAX);
        cursor += h.pages*sizeof(PageRecord) + h.clusters*4;
        const auto first = clusters.size();
        clusters.resize(first + h.clusters);
        read(clusters.data()+first, h.clusters*sizeof(Meshlet));
        size_t used = 0;
        for (size_t i = first; i < clusters.size(); ++i) {
            const auto &m = clusters[i];
            require(m.firstIndex == used && m.indexCount && m.indexCount <= 384 && m.indexCount%3 == 0 &&
                    valid(m.bounds) && valid(m.parent) && valid(m.refined) &&
                    m.error >= 0 && m.error <= m.parentError && std::isfinite(m.parentError));
            used += m.indexCount;
        }
        require(used == h.elements);
        appendIndices(indices, data.data()+cursor, used, vertices);
        cursor += used*4;
        return {uint32_t(first), h.clusters};
    }
};
} // namespace world_pack
