#include "collider-shape.h"
#include <array>
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::physics {
namespace {
const std::array<Point, 96> directions = [] {
    std::array<Point, 96> d{};
    for (std::size_t k = 0; k < d.size(); ++k) {
        const double y = 1 - 2 * (double(k) + .5) / 96, r = std::sqrt(1 - y * y),
                     theta = double(k) * 2.399963229728653;
        d[k] = {std::cos(theta) * r, y, std::sin(theta) * r};
    }
    return d;
}();
} // namespace
bool selectHull(const Point *points, std::size_t n, Hull &out) noexcept {
    if (!points || n < 8 || n > std::numeric_limits<std::size_t>::max() / sizeof(Point))
        return false;
    for (std::size_t i = 0; i < n; ++i)
        for (double v : points[i])
            if (!std::isfinite(v))
                return false;
    Hull result{};
    std::array<double, 96> best{};
    best.fill(-std::numeric_limits<double>::infinity());
    // Share each block bound across all directions, retaining input order for ties.
    for (std::size_t start = 0; start < n;) {
        const std::size_t end = start + std::min<std::size_t>(n - start, n >= 128 ? 32 : n);
        Point lo = points[start], hi = lo;
        if (n >= 128)
            for (std::size_t i = start + 1; i < end; ++i)
                for (int j = 0; j < 3; ++j) {
                    lo[j] = std::min(lo[j], points[i][j]);
                    hi[j] = std::max(hi[j], points[i][j]);
                }
        for (std::size_t k = 0; k < directions.size(); ++k) {
            const auto &d = directions[k];
            if (n >= 128) {
                const double b0 = (d[0] >= 0 ? hi[0] : lo[0]) * d[0], b1 = (d[1] >= 0 ? hi[1] : lo[1]) * d[1],
                             b2 = (d[2] >= 0 ? hi[2] : lo[2]) * d[2];
                const double bound = b0 + b1 + b2;
                // Round-off must not prune a possible first maximum.
                const double margin =
                    8 * std::numeric_limits<double>::epsilon() * (std::abs(b0) + std::abs(b1) + std::abs(b2));
                if (std::isfinite(bound) && std::isfinite(margin) && bound + margin < best[k])
                    continue;
            }
            for (std::size_t i = start; i < end; ++i) {
                const double score = points[i][0] * d[0] + points[i][1] * d[1] + points[i][2] * d[2];
                if (!std::isfinite(score))
                    return false;
                if (score > best[k]) {
                    best[k] = score;
                    result[k] = i;
                }
            }
        }
        start = end;
    }
    out = result;
    return true;
}
} // namespace wild::physics
