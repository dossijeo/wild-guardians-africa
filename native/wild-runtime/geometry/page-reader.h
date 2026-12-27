#pragma once
#include "residency.h"
#include "../resources/archive.h"
#include <filesystem>
#include <fstream>
#include <cstring>
#include <memory>

namespace wild::geometry {
struct Payload {
    std::vector<Meshlet> records;
    std::vector<uint8_t> indices;
};

struct PageSource {
    Directory directory;
    std::filesystem::path path;
    wild::resource::Region region{};
    uint64_t firstByte = 0;
    uint32_t vertices = 0;
    // Procedural sectors are already in memory. Keep their compressed
    // element stream outside VRAM instead of round-tripping through disk.
    std::vector<uint16_t> generated;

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
            const auto next = firstByte + uint64_t(range.first)*4;
            if (next != cursor) file.seekg(std::streamoff(next));
            block.resize(range.count);
            if (!file.read(reinterpret_cast<char *>(block.data()), std::streamsize(range.count)*4))
                throw std::runtime_error("Truncated geometry page");
            cursor = next + uint64_t(range.count)*4;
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
