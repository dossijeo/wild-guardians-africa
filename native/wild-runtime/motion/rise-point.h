#pragma once
#include "rise-ground.h"
#include <cmath>

namespace wild::motion::rise_detail {
using Point = std::array<double, 3>;
inline bool validPalette(const JointMatrix *palette, std::size_t count, const Point &origin) noexcept {
    for (double v : origin)
        if (!std::isfinite(v))
            return false;
    for (std::size_t i = 0; i < count; i++) {
        const auto &m = palette[i].v;
        for (float v : m)
            if (!std::isfinite(v))
                return false;
        if (std::abs(m[3]) > 1e-6 || std::abs(m[7]) > 1e-6 || std::abs(m[11]) > 1e-6 ||
            std::abs(m[15] - 1) > 1e-6)
            return false;
    }

    return true;
}
inline bool deform(const animation::SupportPoint &p, const JointMatrix *palette, std::size_t count,
                   const Point &origin, Point &point) noexcept {
    for (float v : p.position)
        if (!std::isfinite(v))
            return false;
    point = {};
    double total = 0;
    for (int k = 0; k < 4; k++) {
        const double w = p.weights[k];
        const auto id = p.joints[k];
        if (!std::isfinite(w) || w < 0 || id >= count)
            return false;
        total += w;
        if (w == 0)
            continue;
        const auto &m = palette[id].v;
        const double x = p.position[0], y = p.position[1], z = p.position[2];
        for (int j = 0; j < 3; j++)
            point[j] += w * (m[j] * x + m[4 + j] * y + m[8 + j] * z + m[12 + j] + origin[j]);
    }
    if (std::abs(total - 1) > .01)
        return false;
    for (double v : point)
        if (!std::isfinite(v))
            return false;

    return true;
}
} // namespace wild::motion::rise_detail
