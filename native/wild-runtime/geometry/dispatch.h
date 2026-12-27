#pragma once
#include "view.h"
#include <algorithm>
#include <cstdint>
#include <vector>
namespace wild::geometry {
template<class Buffer> struct SelectionBatch {
    Range clusters, instances;
    float displacement = 0;
    Range draws{};
    uint32_t firstOutput = 0;
    Buffer *resident = nullptr;
};
inline constexpr uint32_t commandSize = 20;
struct Uniforms { View view; Range clusters, instances; uint32_t draw, output, tiles; float displacement; };
static_assert(sizeof(Uniforms) == 144);
inline uint32_t tiles(uint32_t count) { return count ? 1 + (count - 1) / 256 : 1; }
template<class B> Uniforms uniforms(const View &view, const B &b) {
    return {view, b.clusters, b.instances, b.draws.first, b.firstOutput, tiles(b.instances.count), b.displacement};
}
template<class B> uint32_t groupsX(const B &b) {
    return b.instances.count <= 8 ? (b.clusters.count + 31) / 32 : b.clusters.count;
}
inline uint32_t reserveSize(uint32_t need, uint64_t limit) {
    return uint32_t(std::min<uint64_t>({limit, UINT32_MAX, uint64_t(need) + (need / 16) * 4}));
}
struct DispatchPlan {
    uint32_t commandBytes = 0, outputBytes = 0;
    template<class B> const char* prepare(std::vector<B> &batches, uint64_t budget) {
        commandBytes = outputBytes = 0;
        uint64_t draws = 0, slots = 0;
        for (auto &b : batches) {
            const auto n = tiles(b.instances.count);
            if (!b.clusters.count || b.clusters.count > 65535 || n > 65535 ||
                uint64_t(b.clusters.first) + b.clusters.count > UINT32_MAX / sizeof(Meshlet) ||
                uint64_t(b.instances.first) + b.instances.count > UINT32_MAX / 32)
                return "Geometry dispatch out of range";
            b.draws = {uint32_t(draws), b.clusters.count * n};
            b.firstOutput = b.instances.count ? uint32_t(slots) : 0;
            draws += b.draws.count;
            slots += uint64_t(b.clusters.count) * b.instances.count;
            if (draws > UINT32_MAX / commandSize || slots > UINT32_MAX / 4)
                return "Geometry output overflow";
        }
        if (!draws) return nullptr;
        const auto args = uint32_t(draws * commandSize), data = uint32_t(std::max<uint64_t>(1, slots) * 4);
        if (uint64_t(args) + data > budget) return "Geometry scratch budget exceeded";
        commandBytes = args; outputBytes = data;
        return nullptr;
    }
};
} // namespace wild::geometry
