#pragma once
#include "world-meadow.h"
#include "world-shadow-policy.h"
#include "geometry/shadow-region.h"
#include "geometry/page-reader.h"
#include "geometry/dispatch.h"

namespace wild::render::geometry_plan {
using Instance = WorldInstance;
using Batch = InstanceBatch;
using sun::V3;
using Groups = std::vector<std::vector<Instance>>;

inline float meshReach(const std::vector<geometry::Meshlet> &records) {
    float reach = 0;
    for (const auto &record : records) {
        const auto &s = record.bounds;
        reach = std::max(reach, std::sqrt(s.x*s.x + s.y*s.y + s.z*s.z) + s.radius);
    }
    return reach;
}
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
        const float tolerance = shadowTolerance(projection, scale);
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
            shadowRanges(records, tolerance, m.sunRanges);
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

// Draw order is sector order followed by material order, even while the
// stream replaces individual resources between frames.
template<class Buffer, class Pages, class Pulses>
void prepareSelections(std::vector<geometry::SelectionBatch<Buffer>> &out,
                       const std::vector<size_t> &visibleSectors, const std::vector<Sector> &sectors,
                       const std::vector<Mesh> &meshes, const std::vector<Batch> &batches,
                       size_t contacts, Pages &stream, const Pulses &pulses) {
    out.clear();
    auto append = [&](size_t id, geometry::Range fallback, geometry::Range instances, float margin) {
        auto *resident = stream.records(id);
        geometry::appendSelectionBatch(out, fallback, resident, resident ? stream.count(id) : 0,
                                       instances, margin);
    };
    for (auto i : visibleSectors)
        append(meshes.size() + i, sectors[i].clusters, {}, 0);
    for (const auto &batch : batches) {
        const auto &m = meshes[batch.mesh];
        const float margin = batch.first >= contacts ? Meadow::windMargin : (pulses.affects(m.name) ? 1.f : 0.f);
        append(batch.mesh, m.clusters, {batch.first, batch.count}, margin);
    }
}

// Immutable instance groups only need a single cut and one set of indirect
// jobs for their lifetime. Dynamic groups still use incremental invalidation.
struct FixedDraw {
    uint32_t first = 0, count = 0;
    size_t job = SIZE_MAX;
    std::vector<geometry::Range> shadow;
};

template<class Draw>
bool prepareFixedPage(const BiomeProps &props, unsigned first, const geometry::ShadowProjection &sun,
                      const std::vector<geometry::Payload> &payloads, std::vector<Draw> &draws,
                      std::vector<geometry::Meshlet> &records, std::vector<geometry::SelectionBatch<void>> &jobs) {
    if (draws.size() != payloads.size() || first >= 20 || draws.size() > 20 - first) return false;
    size_t total = 0;
    for (size_t i = 0; i < draws.size(); ++i) {
        if (draws[i].count != props.slot(first + i).size()) return false;
        if (!draws[i].count) continue;
        const auto n = payloads[i].records.size();
        if (!n || n > UINT32_MAX / sizeof(geometry::Meshlet) - total) return false;
        total += n;
    }
    records.clear();
    records.reserve(total);
    jobs.clear();
    jobs.reserve(draws.size());
    for (size_t i = 0; i < draws.size(); ++i) {
        auto &draw = draws[i];
        draw.job = SIZE_MAX;
        draw.shadow.clear();
        if (!draw.count) continue;
        const auto &source = payloads[i].records;
        shadowRanges(source, shadowTolerance(sun, props.maxScale(first + i)), draw.shadow);
        if (draw.shadow.empty()) return false;
        draw.job = geometry::appendSelectionBatch(jobs,
            {uint32_t(records.size()), uint32_t(source.size())}, static_cast<void *>(nullptr), 0,
            {draw.first, draw.count});
        records.insert(records.end(), source.begin(), source.end());
    }
    return true;
}
} // namespace wild::render::geometry_plan
