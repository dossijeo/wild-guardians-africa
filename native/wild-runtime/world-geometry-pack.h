#pragma once
#include "geometry/page-reader.h"
#include <cmath>
#include <cstring>
#include <stdexcept>
#include <ostream>
#include <utility>

// WGL adapter. The engine's hierarchy builder has no dependency on this format.
namespace world_pack {
using wild::geometry::Hierarchy;
using wild::geometry::Meshlet;
using wild::geometry::Range;
using wild::geometry::Sphere;

constexpr uint32_t legacy = 0x31475657; // WVG1, uint32 indices
constexpr uint32_t version = 0x32475657; // WVG2, width derived from vertex count
struct Header {
    uint32_t magic, vertices, leafIndices, sourceId, clusters, elements, pages;
};
struct PageRecord {
    Range clusters, elements;
    uint32_t pinned;
};
static_assert(sizeof(Header) == 28 && sizeof(PageRecord) == 20);

// Direct and indirect offsets remain in elements regardless of storage width.
inline bool narrowIndices(size_t vertices) { return vertices <= size_t(UINT16_MAX) + 1; }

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
    if (narrowIndices(vertices)) {
        std::vector<uint16_t> compact;
        compact.reserve(h.indices.size());
        for (auto v : h.indices) {
            if (v >= vertices) throw std::invalid_argument("Invalid compact WVG index");
            compact.push_back(uint16_t(v));
        }
        if (compact.size() % 2) compact.push_back(0);
        emit(compact.data(), compact.size()*2);
    } else {
        for (auto v : h.indices)
            if (v >= vertices) throw std::invalid_argument("Invalid WVG index");
        emit(h.indices.data(), h.indices.size()*4);
    }
}

// Borrow a complete record range received from a stream. The reader and
// PageSource use the same validated, seekable input as on disk.
class MemoryRange final : public std::streambuf {
    using Offset = std::streamoff;
    pos_type seekoff(Offset delta, std::ios::seekdir dir, std::ios::openmode mode) override {
        if (!(mode & std::ios::in)) return pos_type(-1);
        const Offset size = egptr() - eback();
        const Offset base = dir == std::ios::beg ? 0 : dir == std::ios::cur ? gptr() - eback() : size;
        if (delta < -base || delta > size - base) return pos_type(-1);
        setg(eback(), eback() + (base + delta), egptr());
        return pos_type(base + delta);
    }
    pos_type seekpos(pos_type pos, std::ios::openmode mode) override {
        return seekoff(Offset(pos), std::ios::beg, mode);
    }
  public:
    const uint8_t *data() const { return reinterpret_cast<const uint8_t *>(eback()); }
    size_t size() const { return size_t(egptr() - eback()); }
    MemoryRange(const uint8_t *data, size_t bytes) {
        if (!data || !bytes || bytes > size_t(PTRDIFF_MAX)) throw std::invalid_argument("Invalid WVG range");
        auto *begin = const_cast<char *>(reinterpret_cast<const char *>(data));
        setg(begin, begin, begin + bytes);
    }
};

struct InitialMesh {
    wild::geometry::PageSource source;
    wild::geometry::Payload payload;
    uint32_t pages;
};

class Reader {
    std::istream &input;
    const uint64_t size;
    const uint8_t *memory = nullptr;
    uint64_t cursor = 0;
    static void require(bool valid) {
        if (!valid) throw std::runtime_error("Invalid or stale WVG package");
    }
    void read(void *ptr, size_t bytes) {
        require(bytes <= size-cursor && bool(input.read(static_cast<char *>(ptr), std::streamsize(bytes))));
        cursor += bytes;
    }
    static bool valid(Sphere s) {
        return std::isfinite(s.x) && std::isfinite(s.y) && std::isfinite(s.z) &&
               std::isfinite(s.radius) && s.radius >= 0;
    }

  public:
    explicit Reader(std::istream &in, uint64_t length) : input(in), size(length) {}
    Reader(std::istream &in, const MemoryRange &range)
        : input(in), size(range.size()), memory(range.data()) {
        require(input.rdbuf() == &range);
    }
    bool done() const { return cursor == size; }

    wild::geometry::PageSource directory(uint32_t vertices, uint32_t leaves, uint32_t id) {
        input.seekg(std::streamoff(cursor));
        Header h{};
        read(&h, sizeof(h));
        const uint32_t width = h.magic == version && narrowIndices(vertices) ? 2 : 4;
        const auto payload = (uint64_t(h.elements)*width + 3) & ~uint64_t(3);
        require((h.magic == version || h.magic == legacy) && vertices && h.vertices == vertices &&
                h.leafIndices == leaves && h.sourceId == id &&
                h.clusters && h.pages && h.pages <= h.clusters && h.elements >= leaves &&
                uint64_t(h.pages)*sizeof(PageRecord) + uint64_t(h.clusters)*(4+sizeof(Meshlet)) +
                    payload <= size-cursor);
        wild::geometry::PageSource source;
        source.vertices = vertices;
        source.indexBytes = width;
        auto &d = source.directory;
        d.pages.reserve(h.pages);
        for (size_t i = 0; i < h.pages; ++i) {
            PageRecord p{};
            read(&p, sizeof(p));
            require(p.pinned <= 1);
            d.pages.push_back({p.clusters, p.elements, p.pinned != 0});
        }
        d.refinement.resize(h.clusters);
        read(d.refinement.data(), h.clusters*4);
        d.records.resize(h.clusters);
        read(d.records.data(), h.clusters*sizeof(Meshlet));
        size_t used = 0;
        for (const auto &m : d.records) {
            require(m.firstIndex == used && valid(m.bounds) && valid(m.parent) && valid(m.refined));
            used += m.indexCount;
        }
        require(used == h.elements);
        d.validate(h.elements, narrowIndices(vertices) ? 2 : 4);
        source.firstByte = cursor;
        cursor += payload;
        return source;
    }

    // A memory range is valid through upload. A seekable file can be
    // reopened later to refine a coarse cut without retaining input bytes.
    InitialMesh initial(const uint8_t *vertices, uint32_t count, const uint8_t *indices,
                        uint32_t elements, float casterScale = 0) {
        auto source = directory(count, elements, sourceId(vertices, count, indices, elements));
        auto &d = source.directory;
        uint32_t pages = uint32_t(d.pages.size());
        if (!memory && d.prefixes.back().bytes > 4096)
            pages = casterScale > 0 ? d.required(.05f / casterScale) : d.roots;
        if (memory && source.indexBytes == (narrowIndices(count) ? 2u : 4u)) {
            // directory() established a contiguous, aligned span in meshlet
            // order. Keep the same leaf error rule as Directory::materialize.
            wild::geometry::Payload upload;
            upload.borrowed = memory + source.firstByte;
            upload.borrowedBytes = size_t(cursor - source.firstByte);
            const auto n = d.prefixes.back().elements;
            if (source.indexBytes == 2) source.validateIndices<uint16_t>(upload.borrowed, n, count);
            else source.validateIndices<uint32_t>(upload.borrowed, n, count);
            upload.records = std::move(d.records);
            for (size_t j = 0; j < upload.records.size(); ++j)
                d.clampError(upload.records[j], j, pages);
            return {{}, std::move(upload), pages};
        }
        auto payload = source.load(pages, input);
        return {std::move(source), std::move(payload), pages};
    }
};
} // namespace world_pack
