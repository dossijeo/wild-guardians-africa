#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>

namespace wild::geometry {
struct Source {
    const void *vertices;
    size_t vertexCount, stride; // float3 position, then optional weighted float attributes
    const void *indices;
    size_t indexCount; // uint32 triangle list
    const float *weights = nullptr;
    size_t attributes = 0;
    uint32_t protect = 0; // discontinuities which must survive simplification
    const uint8_t *locks = nullptr;
};

struct Sphere {
    float x, y, z, radius;
};
// Two shared group tests define a cut through the DAG. Neighbouring clusters
// always evaluate exactly the same boundary.
struct alignas(16) Meshlet {
    Sphere bounds, refined, parent;
    float error, parentError;
    uint32_t firstIndex, indexCount;
};
static_assert(sizeof(Meshlet) == 64 && offsetof(Meshlet, error) == 48);

struct Range {
    uint32_t first = 0, count = 0;
};
struct Page {
    Range meshlets, indices;
    bool pinned;
};
struct Hierarchy {
    std::vector<uint32_t> indices;
    std::vector<Meshlet> meshlets;
    std::vector<Page> pages; // whole groups, ordered roots first
    std::vector<uint32_t> refinement; // page required to replace each meshlet
    // Select a dependency-closed working set. Below the pinned minimum, fail
    // explicitly so the caller can evict a different asset before publishing.
    size_t residentPages(uint64_t bytes) const;
    // Pack a new immutable working set before swapping GPU allocations.
    void pack(uint64_t bytes, std::vector<Meshlet> &records, std::vector<uint32_t> &elements) const;
};
Hierarchy build(const Source &source);
} // namespace wild::geometry
