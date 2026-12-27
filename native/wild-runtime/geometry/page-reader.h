#pragma once
#include "residency.h"
#include "../resources/archive.h"
#include <filesystem>
#include <fstream>
#include <cstring>
#include <memory>
#include <limits>

namespace wild::geometry {
struct Payload {
    std::vector<Meshlet> records;
    std::vector<uint8_t> indices;
    // A complete, already packed range may be used directly until upload.
    // File jobs and converted ranges always own their indices.
    const uint8_t *borrowed = nullptr;
    size_t borrowedBytes = 0;
    const uint8_t *indexData() const { return borrowed ? borrowed : indices.data(); }
    size_t indexSize() const { return borrowed ? borrowedBytes : indices.size(); }
};

struct PageSource {
    Directory directory;
    std::filesystem::path path;
    wild::resource::Region region{};
    uint64_t firstByte = 0;
    uint32_t vertices = 0, indexBytes = 4;
    // Procedural sectors are already in memory. Keep their compressed
    // element stream outside VRAM instead of round-tripping through disk.
    std::vector<uint16_t> generated;

    template<class Index>
    static void validateIndices(const uint8_t *bytes, uint32_t count, uint32_t vertices) {
        if (uint64_t(vertices) > std::numeric_limits<Index>::max()) return;
        for (size_t i = 0; i < count; ++i) {
            Index v;
            std::memcpy(&v, bytes + i*sizeof(Index), sizeof(Index));
            if (v >= vertices) throw std::runtime_error("Invalid geometry index");
        }
    }

    // An independent stream per job keeps the caller's directory cursor intact.
    Payload load(uint32_t count, std::istream &file) const {
        Payload result;
        const auto &limit = directory.prefixes.at(count);
        result.records.reserve(limit.records);
        const size_t width = vertices <= 65536 ? 2 : 4;
        result.indices.resize((size_t(limit.elements)*width + 3) & ~size_t(3));
        size_t used = 0;
        std::vector<uint32_t> block;
        uint64_t cursor = UINT64_MAX;
        directory.materialize(count, result.records, [&](Range range) {
            if (!generated.empty()) {
                if (width != 2 || size_t(range.first) + range.count > generated.size())
                    throw std::runtime_error("Invalid procedural page");
                std::memcpy(result.indices.data()+used, generated.data()+range.first, range.count*2);
                used += range.count*2;
                return;
            }
            const auto next = firstByte + uint64_t(range.first)*indexBytes;
            const auto length = size_t(range.count)*indexBytes;
            if (next != cursor) file.seekg(std::streamoff(next));
            cursor = next + length;
            if (indexBytes == width) {
                auto *dst = result.indices.data() + used;
                if (!file.read(reinterpret_cast<char *>(dst), std::streamsize(length)))
                    throw std::runtime_error("Truncated geometry page");
                if (width == 2) validateIndices<uint16_t>(dst, range.count, vertices);
                else validateIndices<uint32_t>(dst, range.count, vertices);
                used += length;
                return;
            }
            // Previously distributed WVG1 records always stored 32-bit elements.
            if (indexBytes != 4) throw std::runtime_error("Invalid geometry index width");
            block.resize(range.count);
            if (!file.read(reinterpret_cast<char *>(block.data()), std::streamsize(length)))
                throw std::runtime_error("Truncated geometry page");
            for (auto v : block) {
                if (v >= vertices) throw std::runtime_error("Invalid geometry index");
                std::memcpy(result.indices.data()+used, &v, width);
                used += width;
            }
        });
        return result;
    }
    Payload load(uint32_t count) const {
        if (!generated.empty() || !region.length) {
            std::ifstream input;
            if (generated.empty()) input.open(path, std::ios::binary);
            return load(count, input);
        }
        // The WVG directory already validated this byte range. Avoid another
        // directory lookup for every refinement task.
        wild::resource::Input input(path, region);
        return load(count, input);
    }
};
} // namespace wild::geometry
