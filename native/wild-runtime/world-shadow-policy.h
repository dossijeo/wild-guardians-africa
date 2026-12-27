#pragma once
#include "geometry/residency.h"
#include "geometry/shadow-region.h"
#include <string_view>

namespace wild::render {
// Fast-changing crops receive sunlight but never leave a silhouette in the
// static atlas. Use the same rule for upload, invalidation and partial redraws.
inline constexpr bool staticCaster(std::string_view mesh) noexcept {
    return mesh.substr(0, 5) != "crop:";
}

// One projected-error budget for both fully resident and paged geometry.
// A group shares its shadow draw, so its largest instance sets the cut.
inline constexpr int shadowResolution = 2048;
inline constexpr geometry::ShadowRegion fullShadow{0, 0, shadowResolution, shadowResolution};
// The depth load, scissor and caster set must describe the same damage.
// Keep the snapshot independent of the pending region until submission.
struct ShadowPass {
    const geometry::ShadowRegion region;
    const bool clear;
    explicit ShadowPass(geometry::ShadowRegion damage)
        : region(damage), clear(region.left == 0 && region.top == 0 &&
                               region.right == shadowResolution && region.bottom == shadowResolution) {}
    bool empty() const { return region.empty(); }
    int width() const { return region.right - region.left; }
    int height() const { return region.bottom - region.top; }
};

inline float shadowTolerance(const geometry::ShadowProjection &projection, float stretch) {
    return .65f / std::max(.0001f, projection.density * stretch);
}

inline void shadowRanges(const std::vector<geometry::Meshlet> &records, float tolerance,
                         std::vector<geometry::Range> &ranges) {
    ranges.clear();
    geometry::shadowCut(records, tolerance, [&](geometry::Range range) { ranges.push_back(range); });
}
} // namespace wild::render
