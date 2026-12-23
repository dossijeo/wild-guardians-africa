#include "collider-shape.h"
#include <algorithm>
#include <cmath>
#include <limits>
namespace wild::physics {
namespace {
double quantile(double *a, std::size_t n, double fraction) noexcept {
    const std::size_t target = static_cast<std::size_t>(std::floor(double(n - 1) * fraction));
    std::size_t lo = 0, hi = n - 1;
    while (lo < hi) {
        const double x = a[lo], y = a[lo + (hi - lo) / 2], z = a[hi],
                     pivot = std::max(std::min(x, y), std::min(std::max(x, y), z));
        std::size_t lower = lo, i = lo, upper = hi;
        while (i <= upper) {
            if (a[i] < pivot)
                std::swap(a[lower++], a[i++]);
            else if (a[i] > pivot) {
                std::swap(a[upper], a[i]);
                if (upper == 0)
                    break;
                --upper;
            } else
                ++i;
        }
        if (target < lower)
            hi = lower - 1;
        else if (target > upper)
            lo = upper + 1;
        else
            return a[target];
    }
    return a[target];
}
} // namespace
bool fitCollider(const Point *points, std::size_t n, double *scratch, std::size_t capacity,
                 ColliderShape &out) noexcept {
    if (n > std::numeric_limits<std::size_t>::max() / sizeof(Point) || (n && !points))
        return false;
    for (std::size_t i = 0; i < n; i++)
        for (double v : points[i])
            if (!std::isfinite(v))
                return false;
    if (n < 8) {
        out = ColliderShape{};
        return true;
    }
    if (!scratch || capacity < n)
        return false;
    for (std::size_t i = 0; i < n; i++)
        scratch[i] = points[i][0];
    const double x = quantile(scratch, n, .5);
    for (std::size_t i = 0; i < n; i++)
        scratch[i] = points[i][2];
    const double z = quantile(scratch, n, .5);
    for (std::size_t i = 0; i < n; i++)
        scratch[i] = points[i][1];
    const double lo = quantile(scratch, n, .02), hi = quantile(scratch, n, .98);
    for (std::size_t i = 0; i < n; i++) {
        scratch[i] = std::hypot(points[i][0] - x, points[i][2] - z);
        if (!std::isfinite(scratch[i]))
            return false;
    }
    ColliderShape value{};
    value.radius = std::max(.05, quantile(scratch, n, .96) + .025);
    value.halfHeight = std::max(.005, (hi - lo) / 2 - value.radius);
    value.offset = {x, (lo + hi) / 2, z};
    value.samples = n;
    if (!std::isfinite(value.radius) || !std::isfinite(value.halfHeight) || !std::isfinite(value.offset[1]) ||
        !selectHull(points, n, value.hull))
        return false;
    out = value;
    return true;
}
} // namespace wild::physics
