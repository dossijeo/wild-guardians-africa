#pragma once
#include "world-meadow.h"
#include "world-shadow-policy.h"
#include "geometry/shadow-region.h"
#include "geometry/page-reader.h"

namespace wild::render::geometry_plan {
using Instance = WorldInstance;
using Batch = InstanceBatch;
using sun::V3;
using Groups = std::vector<std::vector<Instance>>;

struct Sector {
    wild::geometry::PageSource source;
    wild::geometry::Range clusters;
    wild::geometry::Sphere bounds;
    uint32_t base = 0, voffset = 0, ioffset = 0;
};
struct Mesh {
    std::string name;
    uint32_t texture = 0, vcount = 0, icount = 0, voffset = 0, ioffset = 0;
    wild::geometry::Range clusters;
    wild::geometry::PageSource source;
    uint32_t base = 0, shadowPages = 0;
    float reach = 0, shadowImportance = 0;
    uint32_t cutPages = 0;
    float cutTolerance = 0;
    bool shadowCutChanged(uint32_t available) const {
        return std::min(shadowPages, available) != std::min(shadowPages, cutPages);
    }
    std::vector<wild::geometry::Range> sunRanges;
    // The immutable prefix never participates in object-list diffs.
    size_t fixed = 0;
    float fixedScale = 0;
    std::vector<wild::geometry::ShadowRegion> footprints;
    std::vector<Instance> previousCasters;
};

inline constexpr int shadowResolution = 2048;

// The page provider owns transfers and
// the resource lifetime. Only the number of published pages affects the plan.
template<class Pages>
void prepareSun(bool initial, const sun::Matrix &sunVP, std::vector<Mesh> &meshes,
                const Groups &groups, const Pages &stream, geometry::ShadowRegion &pendingSun) {
    const geometry::ShadowProjection projection(sunVP.x, shadowResolution);
    std::vector<wild::geometry::Meshlet> records;
    for (size_t id = 0; id < meshes.size(); ++id) {
        auto &m = meshes[id];
        if (!staticCaster(m.name)) continue;
        const auto &group = groups[id];
        const auto &geometry = m.source.directory;
        const auto bounds = [&](const Instance &v) {
            return projection.project({v.x, v.y, v.z, v.stretch() * m.reach});
        };
        if (initial) {
            m.footprints.reserve(group.size());
            for (size_t i = 0; i < m.fixed; ++i) {
                m.footprints.push_back(bounds(group[i]));
                m.fixedScale = std::max(m.fixedScale, group[i].stretch());
            }
        }
        m.shadowPages = 0;
        m.shadowImportance = 0;
        auto &previous = m.previousCasters;
        if (previous.empty() && group.empty()) continue;
        const size_t dynamic = group.size() - m.fixed;
        float scale = m.fixedScale;
        for (size_t i = m.fixed; i < group.size(); ++i)
            scale = std::max(scale, group[i].stretch());
        const float tolerance = .65f / std::max(.0001f, projection.density * scale);
        const auto count = stream.pages(id);
        const auto requested = geometry.required(tolerance);
        // A change of scale or availability can change the light's cut for
        // every copy of a mesh, even copies that did not move.
        if (!group.empty()) m.shadowPages = requested;
        const bool recut = m.cutTolerance != tolerance || m.shadowCutChanged(count);
        if (!initial && recut)
            for (const auto &area : m.footprints) pendingSun.include(area);
        m.footprints.resize(m.fixed);
        for (size_t i = 0; i < std::max(previous.size(), dynamic); ++i) {
            const bool had = i < previous.size(), has = i < dynamic;
            const auto idx = m.fixed + i;
            if (has) m.footprints.push_back(bounds(group[idx]));
            if (initial || (!recut && had && has && !std::memcmp(&previous[i], &group[idx], sizeof(Instance))))
                continue;
            if (had) pendingSun.include(bounds(previous[i]));
            if (has) pendingSun.include(m.footprints[idx]);
        }
        previous.assign(group.begin() + m.fixed, group.end());
        if (group.empty()) continue;
        if (requested > m.base) m.shadowImportance = .8f / tolerance;
        if (m.cutPages != count || m.cutTolerance != tolerance) {
            records.clear();
            geometry.materialize(count, records, [](wild::geometry::Range){});
            m.sunRanges.clear();
            wild::geometry::shadowCut(records, tolerance, [&](wild::geometry::Range r) {
                m.sunRanges.push_back(r);
            });
            m.cutPages = count;
            m.cutTolerance = tolerance;
        }
    }
}

inline void casters(const std::vector<Mesh> &meshes, const Groups &groups,
                    const geometry::ShadowRegion &pendingSun, bool full,
                    std::vector<Instance> &all, std::vector<Batch> &draw) {
    for (size_t i = 0; i < groups.size(); ++i) {
        if (!staticCaster(meshes[i].name)) continue;
        const uint32_t first = uint32_t(all.size());
        for (size_t j = 0; j < groups[i].size(); ++j)
            if (full || pendingSun.overlaps(meshes[i].footprints[j]))
                all.push_back(groups[i][j]);
        if (all.size() != first)
            draw.push_back({i, first, uint32_t(all.size()) - first});
    }
}

// Include off-camera shadow casters and use a single projected-error policy
// for the terrain, the static scene and moving vegetation.
template<class Pages>
bool requestPages(const geometry::View &view, const V3 &eye,
                  const std::vector<Mesh> &meshes, const std::vector<Sector> &sectors,
                  const std::vector<Batch> &batches, const std::vector<Instance> &visible,
                  size_t contacts, std::vector<size_t> &visibleSectors,
                  Pages &stream, uint64_t geometryLimit) {
    for (const auto &b : batches) {
        const auto &m = meshes[b.mesh];
        if (m.base == m.source.directory.pages.size()) continue;
        float importance = 0;
        for (size_t j = b.first; j < size_t(b.first) + b.count; ++j) {
            const auto &v = visible[j];
            const float s = v.stretch();
            const float radius = s*m.reach + (b.first >= contacts ? Meadow::windMargin : 1.f);
            if (!view.intersects({v.x, v.y, v.z, radius})) continue;
            const V3 d{v.x-eye.x, v.y-eye.y, v.z-eye.z};
            importance = std::max(importance, s * view.eyeScale[3] / std::max(.0001f, std::sqrt(dot(d,d))-radius));
        }
        stream.want(b.mesh, importance);
    }
    visibleSectors.clear();
    for (size_t i = 0; i < sectors.size(); ++i) {
        const auto &s = sectors[i].bounds;
        if (!view.intersects(s)) continue;
        visibleSectors.push_back(i);
        const V3 d{s.x-eye.x, s.y-eye.y, s.z-eye.z};
        stream.want(meshes.size()+i, view.eyeScale[3] / std::max(.0001f, std::sqrt(dot(d,d))-s.radius));
    }
    for (size_t i = 0; i < meshes.size(); ++i)
        if (meshes[i].shadowImportance > 0) stream.want(i, meshes[i].shadowImportance);
    stream.update(geometryLimit);
    // A partial upload or eviction can change the cut even when neither
    // side holds the entire requested prefix.
    for (size_t i = 0; i < meshes.size(); ++i)
        if (meshes[i].shadowCutChanged(stream.pages(i))) return true;
    return false;
}
} // namespace wild::render::geometry_plan
