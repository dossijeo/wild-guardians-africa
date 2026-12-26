#pragma once
#include "pair-impulse.h"
#include <array>
#include <limits>

namespace wild::physics {
// A snapshot of one actor's capsules for one velocity pass. Positions
// remain unchanged until constraints and terrain are integrated.
struct PairBounds {
    std::array<PairShape, std::tuple_size<Bodies>::value> parts;
    Point lo, hi;
    bool build(const DynamicRig &rig) noexcept {
        if (!rig.bodies || !rig.fit)
            return false;
        for (std::size_t i = 0; i < parts.size(); ++i) {
            if (!pairShape((*rig.bodies)[i], rig.fit->launch.parts[i], rig.fit->volumes[i], parts[i]))
                return false;
            for (unsigned k = 0; k < 3; ++k) {
                lo[k] = i ? std::min(lo[k], parts[i].lo[k]) : parts[i].lo[k];
                hi[k] = i ? std::max(hi[k], parts[i].hi[k]) : parts[i].hi[k];
            }
        }
        return true;
    }
};
struct PairStats {
    std::uint64_t tests = 0, candidates = 0, overlaps = 0;
    double minRootSquared = std::numeric_limits<double>::infinity(), maxDepth = 0;
};
inline bool constrainRigs(const DynamicRig &a, const PairBounds &sa, const DynamicRig &b,
                          const PairBounds &sb, PairStats &stats) noexcept {
    if (!a.bodies || !b.bodies || a.bodies == b.bodies)
        return false;
    ++stats.tests;
    double squared = 0;
    for (unsigned k = 0; k < 3; ++k) {
        const double delta = a.bodies->front().pose.center[k] - b.bodies->front().pose.center[k];
        squared += delta * delta;
    }
    stats.minRootSquared = std::min(stats.minRootSquared, squared);
    for (unsigned k = 0; k < 3; ++k)
        if (sa.hi[k] <= sb.lo[k] || sb.hi[k] <= sa.lo[k])
            return true;
    ++stats.candidates;
    for (std::size_t i = 0; i < sa.parts.size(); ++i)
        for (std::size_t j = 0; j < sb.parts.size(); ++j) {
            PairContact contact{};
            if (!pairOverlap(sa.parts[i], sb.parts[j], contact))
                continue;
            if (!applyPairImpulse((*a.bodies)[i], (*b.bodies)[j], contact))
                return false;
            ++stats.overlaps;
            stats.maxDepth = std::max(stats.maxDepth, contact.depth);
        }
    return true;
}
} // namespace wild::physics
