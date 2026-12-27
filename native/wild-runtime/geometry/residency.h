#pragma once
#include "hierarchy.h"
#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>

namespace wild::geometry {
struct StreamStats {
    uint64_t fixedBytes = 0, detailBytes = 0, reservedBytes = 0, uploaded = 0;
    uint32_t basePages = 0, detailPages = 0, loads = 0, fileLoads = 0, evictions = 0, errors = 0;
    uint64_t shadowTriangles = 0, shadowSource = 0;
    uint32_t shadowPasses = 0;
    bool pending = false;
};

// Metadata stays on the CPU. Elements are fetched by page, independently
// of vertex data and of the application's choice of resource container.
struct Directory {
    std::vector<Page> pages;
    std::vector<Meshlet> records;
    std::vector<uint32_t> refinement;
    uint32_t roots = 0;
    struct Prefix {
        uint32_t records, elements;
        uint64_t bytes;
        float error; // largest remaining refinement error
    };
    std::vector<Prefix> prefixes;

    void validate(uint32_t elements, uint32_t elementBytes) {
        if (pages.empty() || records.empty() || records.size() != refinement.size() ||
            pages.size() > records.size() || (elementBytes != 2 && elementBytes != 4))
            throw std::invalid_argument("Invalid geometry directory");
        roots = 0;
        prefixes.clear();
        prefixes.push_back({});
        std::vector<uint8_t> seen(records.size());
        std::vector<float> errors(pages.size());
        uint64_t total = 0;
        for (size_t i = 0; i < pages.size(); ++i) {
            const auto &p = pages[i];
            if (p.pinned && i == roots) ++roots;
            if (!roots || p.pinned != (i < roots) || !p.meshlets.count || !p.indices.count ||
                uint64_t(p.meshlets.first) + p.meshlets.count > records.size() ||
                uint64_t(p.indices.first) + p.indices.count > elements)
                throw std::invalid_argument("Invalid geometry page bounds");
            uint64_t offset = p.indices.first;
            for (size_t j = p.meshlets.first; j < size_t(p.meshlets.first) + p.meshlets.count; ++j) {
                const auto &m = records[j];
                const uint32_t child = refinement[j];
                if (seen[j]++ || m.firstIndex != offset || !m.indexCount || m.indexCount > 384 ||
                    m.indexCount % 3 || !(m.error >= 0 && m.error <= m.parentError) ||
                    !std::isfinite(m.parentError) || p.pinned != (m.parentError == std::numeric_limits<float>::max()) ||
                    (child != UINT32_MAX && (child <= i || child >= pages.size())))
                    throw std::invalid_argument("Invalid geometry dependency");
                if (child != UINT32_MAX) errors[child] = std::max(errors[child], m.error);
                offset += m.indexCount;
            }
            if (offset != uint64_t(p.indices.first) + p.indices.count)
                throw std::invalid_argument("Invalid geometry page length");
            total += p.indices.count;
            const auto count = prefixes.back().records + p.meshlets.count;
            const uint64_t bytes = count * sizeof(Meshlet) + ((total * elementBytes + 3) & ~uint64_t(3));
            prefixes.push_back({count, uint32_t(total), bytes, 0});
        }
        if (prefixes.back().records != records.size() || total != elements ||
            prefixes.back().bytes > UINT32_MAX)
            throw std::invalid_argument("Incomplete geometry directory");
        for (size_t i = pages.size(); i-- > roots;)
            prefixes[i].error = std::max(errors[i], prefixes[i+1].error);
    }

    // threshold is the maximum tolerated error in local mesh coordinates.
    uint32_t required(float threshold) const {
        auto it = std::lower_bound(prefixes.begin() + roots, prefixes.end(), std::max(0.f, threshold),
                                   [](const Prefix &p, float e) { return p.error > e; });
        return uint32_t(it - prefixes.begin());
    }

    // A meshlet with no available child is a leaf for this upload.
    void clampError(Meshlet &m, size_t index, uint32_t count) const {
        if (refinement[index] >= count) m.error = 0;
    }

    // Maintain the original triangle order within the selected prefix.
    // Missing children must never cause a hole when the eye enters a group.
    template<class Read>
    void materialize(uint32_t count, std::vector<Meshlet> &out, Read read) const {
        if (!roots || count < roots || count > pages.size())
            throw std::invalid_argument("Missing root page");
        std::vector<uint32_t> order(count);
        for (uint32_t i = 0; i < count; ++i) order[i] = i;
        std::sort(order.begin(), order.end(), [&](uint32_t a, uint32_t b) {
            return pages[a].indices.first < pages[b].indices.first;
        });
        uint32_t first = 0;
        for (auto index : order) {
            const auto &p = pages[index];
            read(p.indices);
            for (size_t j = p.meshlets.first; j < size_t(p.meshlets.first) + p.meshlets.count; ++j) {
                auto m = records[j];
                clampError(m, j, count);
                m.firstIndex = first;
                first += m.indexCount;
                out.push_back(m);
            }
        }
    }
};

// An orthographic shadow map has constant texel density. Select once per
// caster group when the cached map changes, not once per instance or frame.
template<class Emit>
uint64_t shadowCut(const std::vector<Meshlet> &records, float localError, Emit emit) {
    Range span{};
    uint64_t count = 0;
    for (const auto &m : records) {
        if (m.error > localError || m.parentError <= localError) continue;
        if (span.count && span.first + span.count != m.firstIndex) {
            emit(span);
            span = {};
        }
        if (!span.count) span.first = m.firstIndex;
        span.count += m.indexCount;
        count += m.indexCount;
    }
    if (span.count) emit(span);
    return count;
}

// One replaceable allocation per resource, including the coarser records
// it references. The permanent fallback is charged separately exactly once.
struct Demand {
    const Directory *directory = nullptr;
    float importance = 0;
    uint32_t base = 0, current = 0, target = 0, idle = 0;
    uint64_t size(uint32_t n) const { return n <= base ? 0 : directory->prefixes[n].bytes; }
};
class Residency {
    std::vector<size_t> order;
  public:
    const std::vector<size_t> &plan(std::vector<Demand> &assets, uint64_t available) {
        order.clear();
        for (size_t i = 0; i < assets.size(); ++i) {
            auto &a = assets[i];
            a.target = a.base;
            if (a.base == a.directory->pages.size()) continue;
            // A distant resource that fits in its fallback is as cold as an
            // invisible one. Give it the same grace period during camera pans.
            if (a.importance * a.directory->prefixes[a.base].error > .8f) a.idle = 0;
            else if (a.current == a.base || a.idle >= 90) continue;
            else ++a.idle;
            order.push_back(i);
        }
        auto rank = [&](size_t i) {
            const auto &a = assets[i];
            return a.idle ? -float(a.idle) : a.importance * (a.current > a.base ? 1.15f : 1.f);
        };
        std::sort(order.begin(), order.end(), [&](size_t i, size_t j) {
            return rank(i) == rank(j) ? i < j : rank(i) > rank(j);
        });
        for (auto i : order) {
            auto &a = assets[i];
            auto n = a.idle ? a.current : a.directory->required(.8f / a.importance);
            while (n > a.base && a.size(n) > available) --n;
            a.target = std::max(a.base, n);
            available -= a.size(a.target);
        }
        // Only use leftover space. Avoid replacing a live allocation just
        // to shrink it, or re-uploading a small resource one page at a time.
        for (auto i : order) {
            auto &a = assets[i];
            if (a.idle || a.target == a.base) continue;
            const auto full = uint32_t(a.directory->pages.size());
            const auto keep = a.size(full) <= 64 * 1024 ? full : a.current;
            if (keep <= a.target) continue;
            const auto extra = a.size(keep) - a.size(a.target);
            if (extra > available) continue;
            available -= extra;
            a.target = keep;
        }
        return order;
    }
};
} // namespace wild::geometry
