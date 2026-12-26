#include "hierarchy.h"
#include <meshoptimizer.h>
#define CLUSTERLOD_IMPLEMENTATION
#include <clusterlod.h>
#include <cmath>
#include <cstring>
#include <stdexcept>

namespace wild::geometry {
namespace {
struct Group {
    clodBounds threshold;
    Range meshlets, indices;
};
struct Builder {
    std::vector<Group> groups;
    Hierarchy result;
};
Sphere sphere(const clodBounds &b) {
    return {b.center[0], b.center[1], b.center[2], b.radius};
}
int emit(void *context, clodGroup group, const clodCluster *clusters, size_t count) {
    auto &builder = *static_cast<Builder *>(context);
    auto &dst = builder.result;
    const auto first = uint32_t(dst.indices.size());
    const auto start = uint32_t(dst.meshlets.size());
    for (size_t i = 0; i < count; ++i) {
        const auto &c = clusters[i];
        const auto lower = c.refined < 0 ? clodBounds{} : builder.groups.at(c.refined).threshold;
        if (dst.indices.size() + c.index_count > UINT32_MAX / sizeof(uint32_t))
            throw std::length_error("Geometry exceeds SDL buffer size");
        dst.meshlets.push_back({sphere(c.bounds), sphere(lower), sphere(group.simplified),
                                lower.error, group.simplified.error,
                                uint32_t(dst.indices.size()), uint32_t(c.index_count)});
        dst.refinement.push_back(c.refined < 0 ? UINT32_MAX : uint32_t(c.refined));
        dst.indices.insert(dst.indices.end(), c.indices, c.indices + c.index_count);
    }
    builder.groups.push_back({group.simplified, {start, uint32_t(count)},
                              {first, uint32_t(dst.indices.size()) - first}});
    return int(builder.groups.size() - 1);
}
} // namespace

Hierarchy build(const Source &s) {
    if (!s.vertices || !s.indices || !s.vertexCount || !s.indexCount || s.indexCount % 3 ||
        s.indexCount > UINT32_MAX / 4 || s.stride % 4 || s.stride > 124 || s.attributes > 16 ||
        s.stride < (3 + s.attributes) * 4 || s.vertexCount > UINT32_MAX / s.stride ||
        (s.attributes && !s.weights) || (s.protect >> s.attributes))
        throw std::invalid_argument("Invalid geometry source");
    // Input may be an unaligned slice of a file. Never reinterpret its bytes
    // as typed objects and never pass unvalidated indices into meshoptimizer.
    std::vector<float> vertices(s.vertexCount * (s.stride / 4));
    std::vector<unsigned int> indices(s.indexCount);
    std::memcpy(vertices.data(), s.vertices, s.vertexCount * s.stride);
    std::memcpy(indices.data(), s.indices, s.indexCount * 4);
    for (auto index : indices)
        if (index >= s.vertexCount)
            throw std::invalid_argument("Geometry index out of bounds");
    for (size_t i = 0; i < s.vertexCount; ++i)
        for (size_t j = 0; j < 3 + s.attributes; ++j)
            if (!std::isfinite(vertices[i * (s.stride / 4) + j]))
                throw std::invalid_argument("Non-finite geometry vertex");
    for (size_t i = 0; i < s.attributes; ++i)
        if (!std::isfinite(s.weights[i]) || s.weights[i] < 0)
            throw std::invalid_argument("Invalid attribute weight");

    auto config = clodDefaultConfig(128);
    config.optimize_bounds = true;
    config.simplify_fallback_sloppy = false;
    config.simplify_error_clamped = false;
    config.simplify_error_merge_additive = .25f;
    const clodMesh mesh{indices.data(), indices.size(), s.vertexCount, vertices.data(), s.stride,
                        s.attributes ? vertices.data() + 3 : nullptr, s.attributes ? s.stride : 0,
                        s.locks, s.weights, s.attributes, s.protect};
    Builder builder;
    clodBuild(config, mesh, &builder, emit);
    auto &out = builder.result;
    // Terminal groups can occur at any depth. Pin all of them before
    // scheduling refinements in reverse topological order.
    std::vector<uint32_t> pageId(builder.groups.size());
    for (bool pin : {true, false})
        for (auto it = builder.groups.rbegin(); it != builder.groups.rend(); ++it)
            if ((it->threshold.error == FLT_MAX) == pin) {
                pageId[size_t(&*it-builder.groups.data())] = uint32_t(out.pages.size());
                out.pages.push_back({it->meshlets, it->indices, pin});
            }
    for (auto &id : out.refinement)
        if (id != UINT32_MAX)
            id = pageId[id];
    return std::move(out);
}

size_t Hierarchy::residentPages(uint64_t bytes) const {
    size_t count = 0;
    for (const auto &p : pages) {
        const uint64_t size = uint64_t(p.indices.count) * 4 + uint64_t(p.meshlets.count) * sizeof(Meshlet);
        if (size > bytes) {
            if (p.pinned)
                throw std::length_error("Geometry budget below root set");
            break;
        }
        bytes -= size;
        ++count;
    }
    return count;
}

void Hierarchy::pack(uint64_t bytes, std::vector<Meshlet> &records, std::vector<uint32_t> &elements) const {
    const size_t count = residentPages(bytes);
    records.clear();
    elements.clear();
    for (size_t i = 0; i < count; ++i) {
        const auto &page = pages[i];
        for (size_t n = page.meshlets.first; n < page.meshlets.first + page.meshlets.count; ++n) {
            auto m = meshlets[n];
            // Until the entire finer group is present, its coarse replacement
            // must remain drawable even when the camera enters the sphere.
            if (refinement[n] >= count)
                m.error = 0;
            m.firstIndex = uint32_t(elements.size()) + (m.firstIndex - page.indices.first);
            records.push_back(m);
        }
        auto first = indices.begin() + page.indices.first;
        elements.insert(elements.end(), first, first + page.indices.count);
    }
}
} // namespace wild::geometry
