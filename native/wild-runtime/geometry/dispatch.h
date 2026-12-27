#pragma once
#include "view.h"
#include <algorithm>
#include <cstdint>
#include <cmath>
#include <limits>
#include <vector>
namespace wild::geometry {
template<class Buffer> struct SelectionBatch {
    Range clusters, instances;
    float displacement = 0;
    Range draws{};
    uint32_t firstOutput = 0;
    Buffer *resident = nullptr;
};
// Construct jobs in material order without allocating anything beyond the
// caller's existing vector. A resident cluster stream uses local offsets.
template<class Buffer>
size_t appendSelectionBatch(std::vector<SelectionBatch<Buffer>> &out, Range fallback, Buffer *resident,
                            uint32_t residentCount, Range instances = {}, float displacement = 0) {
    const auto index = out.size();
    out.push_back({resident ? Range{0, residentCount} : fallback, instances, displacement, {}, 0, resident});
    return index;
}
struct SelectionBounds {
    uint64_t clusterBytes = std::numeric_limits<uint64_t>::max();
    uint64_t instanceBytes = std::numeric_limits<uint64_t>::max();
    bool requireInstances = false;
};
inline bool validSelectionView(const View &view) {
    for (const auto &plane : view.planes) for (float v : plane) if (!std::isfinite(v)) return false;
    for (float v : view.eyeScale) if (!std::isfinite(v)) return false;
    return view.eyeScale[3] > 0;
}
inline constexpr uint32_t commandSize = 20;
struct Uniforms { View view; Range clusters, instances; uint32_t draw, output, tiles; float displacement; };
static_assert(sizeof(Uniforms) == 144);
inline uint32_t tiles(uint32_t count) { return count ? 1 + (count - 1) / 256 : 1; }
// DispatchPlan limits draw offsets to UINT32_MAX / commandSize. The high bit
// selects a vertex binding rebased to each draw (no indirect-first-instance).
inline constexpr uint32_t localInstanceFlag = 0x80000000u;
template<class B> Uniforms uniforms(const View &view, const B &b, bool localInstances = false) {
    return {view, b.clusters, b.instances, b.draws.first | (localInstances ? localInstanceFlag : 0u),
            b.firstOutput, tiles(b.instances.count), b.displacement};
}
// Offsets in compacted instance IDs, not bytes. Matches selectCS for both batch sizes.
template<class B> Range compactRange(const B &b, uint32_t drawLocal) {
    if (!b.instances.count || drawLocal >= b.draws.count) return {};
    const uint32_t n = tiles(b.instances.count), start = (drawLocal % n) * 256;
    return {b.firstOutput + (drawLocal / n) * b.instances.count + start,
            std::min(256u, b.instances.count - start)};
}
template<class B> uint32_t groupsX(const B &b) {
    return b.instances.count <= 8 ? (b.clusters.count + 31) / 32 : b.clusters.count;
}
template<class B> uint64_t commandOffset(const B &b, uint32_t drawLocal = 0) {
    return (uint64_t(b.draws.first) + drawLocal) * commandSize;
}
inline uint32_t reserveSize(uint32_t need, uint64_t limit) {
    return uint32_t(std::min<uint64_t>({limit, UINT32_MAX, uint64_t(need) + (need / 16) * 4}));
}
struct DispatchPlan {
    uint32_t commandBytes = 0, outputBytes = 0;
    // A partition of one instance upload needs at most one initial tile per
    // mesh. Each additional tile consumes 256 rows. Charging every extra
    // tile to the largest mesh bounds the commands, regardless of split.
    // These are reservation offsets only. Run prepare on the actual ranges
    // before recording commands, as for a streamed instance upload.
    template<class B> const char* reservePartition(std::vector<B> &jobs, uint32_t capacity,
                                                  uint64_t budget, SelectionBounds bounds) {
        commandBytes = outputBytes = 0;
        if (!capacity || jobs.empty()) return "Empty geometry partition";
        auto *largest = jobs.data();
        for (auto &job : jobs) {
            job.instances = {0, 1};
            if (job.clusters.count > largest->clusters.count) largest = &job;
        }
        largest->instances.count = capacity;
        if (auto error = prepare(jobs, UINT64_MAX, bounds)) return error;
        // Every input row is compacted by only one mesh.
        outputBytes = uint32_t(uint64_t(largest->clusters.count) * capacity * sizeof(uint32_t));
        if (uint64_t(commandBytes) + outputBytes > budget) {
            commandBytes = outputBytes = 0;
            return "Geometry scratch budget exceeded";
        }
        return nullptr;
    }
    template<class B> const char* prepare(std::vector<B> &batches, uint64_t budget, SelectionBounds bounds = {}) {
        commandBytes = outputBytes = 0;
        uint64_t draws = 0, slots = 0;
        for (auto &b : batches) {
            const auto n = tiles(b.instances.count);
            if ((bounds.requireInstances && !b.instances.count) ||
                !std::isfinite(b.displacement) || b.displacement < 0 ||
                (uint64_t(b.clusters.first) + b.clusters.count) * sizeof(Meshlet) > bounds.clusterBytes ||
                (uint64_t(b.instances.first) + b.instances.count) * 32 > bounds.instanceBytes ||
                !b.clusters.count || b.clusters.count > 65535 || n > 65535 ||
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
