#pragma once
#include "hierarchy.h"
#include <algorithm>
#include <cmath>

namespace wild::geometry {

// Half-open pixel bounds on a fixed, orthographic shadow map. Every changed
// caster contributes both its previous and its new footprint. A clear inside
// this rectangle must be followed by all overlapping casters, including ones
// that did not move or are outside the camera frustum.
struct ShadowRegion {
    int left = 0, top = 0, right = 0, bottom = 0;
    bool empty() const { return left >= right || top >= bottom; }
    bool overlaps(ShadowRegion other) const {
        return !empty() && !other.empty() && left < other.right && other.left < right &&
               top < other.bottom && other.top < bottom;
    }
    void include(ShadowRegion other) {
        if (other.empty()) return;
        if (empty()) { *this = other; return; }
        left = std::min(left, other.left);
        right = std::max(right, other.right);
        top = std::min(top, other.top);
        bottom = std::max(bottom, other.bottom);
    }
};

struct ShadowProjection {
    const float *matrix;
    int resolution;
    float density;

    ShadowProjection(const float *m, int size) : matrix(m), resolution(size) {
        auto length = [m](int i) { return std::hypot(m[i], m[i+4], m[i+8]); };
        density = size * .5f * std::max(length(0), length(1));
    }

    ShadowRegion project(Sphere s) const {
        const auto axis = [&](int row) {
            return matrix[row]*s.x + matrix[row+4]*s.y + matrix[row+8]*s.z + matrix[row+12];
        };
        const float x = .5f * resolution * (1.f + axis(0));
        const float y = .5f * resolution * (1.f - axis(1));
        const float radius = s.radius * density + 2.f; // outward raster and rounding margin
        if (!std::isfinite(x) || !std::isfinite(y) || !std::isfinite(radius))
            return {0, 0, resolution, resolution};
        const auto clip = [&](float v) { return std::clamp(v, 0.f, float(resolution)); };
        return {int(clip(x-radius)), int(clip(y-radius)),
                int(std::ceil(clip(x+radius))), int(std::ceil(clip(y+radius)))};
    }
};
} // namespace wild::geometry
