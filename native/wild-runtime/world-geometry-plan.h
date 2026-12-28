#pragma once
#include "world-meadow.h"
#include "world-terrain-geometry.h"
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
inline float largestScale(const std::vector<Instance> &rows, size_t first, size_t count, float scale = 0) {
    for (size_t i = first; i < first + count; ++i) scale = std::max(scale, rows[i].stretch());
    return scale;
}

// The light sees every caster, including rows omitted from the camera pass.
// Fixed scenery keeps its projected bounds. Only mutable rows need a copy
// of their last transform to invalidate both sides of a change.
struct ShadowCasters {
    float reach = 0;
    size_t fixed = 0;
    float fixedScale = 0;
    float cutTolerance = 0;
    std::vector<geometry::ShadowRegion> footprints;
    std::vector<Instance> previousCasters;

    // All copies use the cut chosen for the largest one. A change to that
    // cut, including newly available detail, invalidates stationary copies too.
    template<class Select>
    void update(const geometry::ShadowProjection &sun, const std::vector<Instance> &rows,
                size_t first, size_t count, bool initial, geometry::ShadowRegion &pending, Select select) {
        if (initial) fixedScale = largestScale(rows, first, fixed);
        bool recut = false;
        if (count) {
            const float scale = largestScale(rows, first + fixed, count - fixed, fixedScale);
            const float tolerance = shadowTolerance(sun, scale);
            const bool resized = cutTolerance != tolerance;
            const bool detailChanged = select(tolerance, resized);
            recut = resized || detailChanged;
            cutTolerance = tolerance;
        }
        project(sun, rows, first, count, initial, recut, pending);
    }

    void project(const geometry::ShadowProjection &sun, const std::vector<Instance> &rows,
                 size_t first, size_t count, bool initial, bool recut, geometry::ShadowRegion &pending) {
        const auto bounds = [&](const Instance &v) {
            return sun.project({v.x, v.y, v.z, v.stretch() * reach});
        };
        if (initial) {
            footprints.clear();
            footprints.reserve(count);
            for (size_t i = 0; i < fixed; ++i) footprints.push_back(bounds(rows[first+i]));
        } else if (recut) {
            for (const auto &area : footprints) pending.include(area);
        }
        const auto begin = rows.begin() + first + fixed;
        const size_t dynamic = count - fixed;
        const size_t old = previousCasters.size();
        footprints.resize(count);
        for (size_t i = 0; i < std::max(old, dynamic); ++i) {
            if (!initial && !recut && i < old && i < dynamic &&
                !std::memcmp(&previousCasters[i], &begin[i], sizeof(Instance))) continue;
            if (!initial && i < old) pending.include(bounds(previousCasters[i]));
            if (i < dynamic) {
                footprints[fixed+i] = bounds(begin[i]);
                if (!initial) pending.include(footprints[fixed+i]);
            }
        }
        previousCasters.assign(begin, begin + dynamic);
    }

    // The light selects the same rows whether the upload stores transforms
    // or indices into a resident page. Keep the range relative to that upload.
    template<class Row, class Read>
    geometry::Range append(size_t count, const ShadowPass &pass, std::vector<Row> &out, Read read) const {
        const auto first = uint32_t(out.size());
        if (!pass.empty())
            for (size_t j = 0; j < count; ++j)
                if (pass.clear || pass.region.overlaps(footprints[j])) out.push_back(read(j));
        return {first, uint32_t(out.size()) - first};
    }
};
struct Mesh : ShadowCasters {
    std::string name;
    uint32_t texture = 0, vcount = 0, icount = 0, voffset = 0, ioffset = 0;
    wild::geometry::Range clusters;
    wild::geometry::PageSource source;
    uint32_t base = 0, shadowPages = 0;
    float shadowImportance = 0;
    uint32_t cutPages = 0;
    bool shadowCutChanged(uint32_t available) const {
        return std::min(shadowPages, available) != std::min(shadowPages, cutPages);
    }
    std::vector<wild::geometry::Range> shadow;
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
        m.shadowPages = 0;
        m.shadowImportance = 0;
        if (m.previousCasters.empty() && group.empty()) continue;
        m.update(projection, group, 0, group.size(), initial, pendingSun, [&](float tolerance, bool resized) {
            const auto &geometry = m.source.directory;
            const auto count = stream.pages(id);
            m.shadowPages = geometry.required(tolerance);
            if (m.shadowPages > m.base) m.shadowImportance = .8f / tolerance;
            const bool detailChanged = m.shadowCutChanged(count);
            if (m.cutPages != count || resized) {
                records.clear();
                geometry.materialize(count, records, [](wild::geometry::Range){});
                shadowRanges(records, tolerance, m.shadow);
                m.cutPages = count;
            }
            return detailChanged;
        });
    }
}

// Each upload starts a new list. A paged scene copies transforms while
// a resident page references its persistent transform buffer by row ID.
// Both emit only the non-empty meshes, in material order for this page.
struct CasterGroup {
    const ShadowCasters &bounds;
    size_t count;
};

template<class Row, class Group, class Read>
void shadowBatches(size_t size, const ShadowPass &pass, std::vector<Row> &rows,
                   std::vector<Batch> &draw, Group group, Read read) {
    rows.clear();
    draw.clear();
    if (pass.empty()) return;
    for (size_t i = 0; i < size; ++i) {
        const auto g = group(i);
        if (!g.count) continue;
        const auto range = g.bounds.append(g.count, pass, rows,
            [&](size_t j) -> decltype(auto) { return read(i, j); });
        if (range.count) draw.push_back({i, range.first, range.count});
    }
}

inline void casters(const std::vector<Mesh> &meshes, const Groups &groups,
                    const ShadowPass &pass, std::vector<Instance> &rows, std::vector<Batch> &draw) {
    shadowBatches(groups.size(), pass, rows, draw, [&](size_t i) {
        return CasterGroup{meshes[i], staticCaster(meshes[i].name) ? groups[i].size() : 0};
    }, [&](size_t i, size_t j) -> const Instance & { return groups[i][j]; });
}

template<class Draw>
void residentCasters(const std::vector<Draw> &meshes, const ShadowPass &pass,
                     std::vector<uint32_t> &ids, std::vector<Batch> &draw) {
    shadowBatches(meshes.size(), pass, ids, draw, [&](size_t i) {
        const auto &m = meshes[i];
        return CasterGroup{m.casters, m.castsSun ? m.count : 0u};
    }, [&](size_t i, size_t j) { return meshes[i].first + uint32_t(j); });
}

// Bind once per selected mesh, then submit every range of its current cut.
// The backend can apply the base instance at binding or at draw time.
template<class Draw, class Bind, class Submit>
void drawCasters(const std::vector<Draw> &meshes, const std::vector<Batch> &draw,
                 Bind bind, Submit submit) {
    for (const auto &batch : draw) {
        const auto &mesh = meshes[batch.mesh];
        bind(mesh, batch);
        for (const auto &range : mesh.shadow) submit(range, batch);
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
    visibleTerrainRuns(view, sectors, [&](size_t first, size_t end) {
        for (size_t i = first; i < end; ++i) {
            const auto &s = sectors[i].bounds;
            visibleSectors.push_back(i);
            const V3 d{s.x-eye.x, s.y-eye.y, s.z-eye.z};
            stream.want(meshes.size()+i, view.eyeScale[3] / std::max(.0001f, std::sqrt(dot(d,d))-s.radius));
        }
    });
    for (size_t i = 0; i < meshes.size(); ++i)
        if (meshes[i].shadowImportance > 0) stream.want(i, meshes[i].shadowImportance);
    stream.update(geometryLimit);
    // A partial upload or eviction can change the cut even when neither
    // side holds the entire requested prefix.
    for (size_t i = 0; i < meshes.size(); ++i)
        if (meshes[i].shadowCutChanged(stream.pages(i))) return true;
    return false;
}

inline float selectionMargin(bool cover, bool affectedCrop) {
    return cover ? Meadow::windMargin : (affectedCrop ? 1.f : 0.f);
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
        const float margin = selectionMargin(batch.first >= contacts, batch.first < contacts && pulses.affects(m.name));
        append(batch.mesh, m.clusters, {batch.first, batch.count}, margin);
    }
}

// A resident cover page has immutable meshlets and a varying partition of
// the same instance upload. Keep the order supplied by gatherCover and pack
// only active jobs, using the same dispatch planner as the streamed path.
template<class Meshes>
bool prepareCoverSelections(Meshes &meshes, const std::vector<Batch> &ranges, uint32_t rows,
                            std::vector<geometry::SelectionBatch<void>> &jobs) {
    jobs.clear();
    for (auto &m : meshes) m.job = SIZE_MAX;
    uint32_t cursor = 0;
    for (const auto &r : ranges) {
        if (r.mesh >= meshes.size() || !r.count || r.first != cursor || r.count > rows - cursor)
            return false;
        auto &m = meshes[r.mesh];
        if (m.job != SIZE_MAX) return false;
        m.job = geometry::appendSelectionBatch(jobs, m.clusters, static_cast<void *>(nullptr), 0,
                                               {r.first, r.count}, selectionMargin(true, false));
        cursor += r.count;
    }
    return cursor == rows;
}

// Immutable groups skip unused slots. Moving groups may need every mesh
// after a camera change, but share a single instance allocation.
struct FixedDraw {
    uint32_t first = 0, count = 0;
    size_t job = SIZE_MAX;
    std::vector<geometry::Range> shadow;
    geometry::Range clusters{};
};

template<class Draw>
bool packPage(const std::vector<geometry::Payload> &payloads, std::vector<Draw> &draws,
              std::vector<geometry::Meshlet> &records, bool moving) {
    if (payloads.size() != draws.size() || payloads.empty()) return false;
    size_t total = 0;
    for (size_t i = 0; i < draws.size(); ++i) {
        if (!moving && !draws[i].count) continue;
        const auto n = payloads[i].records.size();
        if (!n || n > UINT32_MAX / sizeof(geometry::Meshlet) - total) return false;
        total += n;
    }
    records.clear();
    records.reserve(total);
    for (size_t i = 0; i < draws.size(); ++i) {
        auto &draw = draws[i];
        draw.clusters = {};
        draw.job = SIZE_MAX;
        draw.shadow.clear();
        if (!moving && !draw.count) continue;
        const auto &source = payloads[i].records;
        draw.clusters = {uint32_t(records.size()), uint32_t(source.size())};
        records.insert(records.end(), source.begin(), source.end());
    }
    return true;
}

// Resident pages select directly from the ordered transform buffer. A change
// of occupancy can leave a mesh empty without removing its geometry.
template<class Draw, class Prepare>
bool residentDraws(std::vector<Draw> &draws, std::vector<geometry::SelectionBatch<void>> &jobs, Prepare prepare) {
    jobs.clear();
    jobs.reserve(draws.size());
    for (size_t i = 0; i < draws.size(); ++i) {
        auto &draw = draws[i];
        draw.job = SIZE_MAX;
        if (!draw.count) {
            draw.shadow.clear();
            continue;
        }
        if (!draw.clusters.count || !prepare(i, draw)) return false;
        draw.job = geometry::appendSelectionBatch(jobs, draw.clusters, static_cast<void *>(nullptr), 0,
                                                   {draw.first, draw.count});
    }
    return true;
}

struct PlacedDraw : FixedDraw {
    bool castsSun = true;
    ShadowCasters casters;
    std::vector<geometry::Meshlet> shadowRecords;
};

// A placement edit may alter the light cut of unchanged copies. Reuse
// indirect commands while the mesh partition itself stays the same.
template<class Draw, class Counts>
bool preparePlacement(const geometry::ShadowProjection &sun, const std::vector<Instance> &rows,
                      const Counts &counts, std::vector<Draw> &draws, geometry::ShadowRegion &pending,
                      bool &repartition, std::vector<geometry::SelectionBatch<void>> &jobs) {
    if (counts.size() < draws.size() || rows.size() > UINT32_MAX) return false;
    repartition = false;
    uint32_t first = 0;
    for (size_t i = 0; i < draws.size(); ++i) {
        auto &m = draws[i];
        if (counts[i] > rows.size() - first) return false;
        repartition |= m.count != counts[i];
        m.first = first;
        m.count = counts[i];
        first += m.count;
        if (!m.castsSun) continue;
        m.casters.update(sun, rows, m.first, m.count, false, pending, [&](float tolerance, bool resized) {
            if (resized || m.shadow.empty()) shadowRanges(m.shadowRecords, tolerance, m.shadow);
            return false; // All detail is resident for the lifetime of this page.
        });
    }
    return first == rows.size() && residentDraws(draws, jobs, [](size_t, const auto &m) {
        return !m.castsSun || !m.shadow.empty();
    });
}

template<class Draw, class Pulses>
void updateMargins(const std::vector<Draw> &draws, const std::vector<std::string> &names,
                   const Pulses &pulses, std::vector<geometry::SelectionBatch<void>> &jobs) {
    for (size_t i = 0; i < draws.size(); ++i)
        if (draws[i].job != SIZE_MAX)
            jobs[draws[i].job].displacement = selectionMargin(false, pulses.affects(names[i]));
}

template<class Draw>
bool prepareFixedPage(const BiomeProps &props, unsigned first, const geometry::ShadowProjection &sun,
                      const std::vector<geometry::Payload> &payloads, std::vector<Draw> &draws,
                      std::vector<geometry::Meshlet> &records, std::vector<geometry::SelectionBatch<void>> &jobs) {
    if (first >= 20 || draws.size() > 20 - first) return false;
    for (size_t i = 0; i < draws.size(); ++i)
        if (draws[i].count != props.slot(first + i).size()) return false;
    if (!packPage(payloads, draws, records, false)) return false;
    return residentDraws(draws, jobs, [&](size_t i, auto &draw) {
        shadowRanges(payloads[i].records, shadowTolerance(sun, props.maxScale(first + i)), draw.shadow);
        return !draw.shadow.empty();
    });
}
} // namespace wild::render::geometry_plan
