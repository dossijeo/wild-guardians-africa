#pragma once
#include "../physics/impact-rotation.h"
#include <algorithm>
#include <cmath>

namespace wild::motion {
// Extract a normalized quaternion from an affine positive-scale rotation.
inline bool localRotation(const Matrix &matrix, physics::Quaternion &out) noexcept {
    const auto &m = matrix.v;
    for (double v : m)
        if (!std::isfinite(v))
            return false;
    if (std::abs(m[3]) > 1e-8 || std::abs(m[7]) > 1e-8 || std::abs(m[11]) > 1e-8 ||
        std::abs(m[15] - 1) > 1e-8)
        return false;
    const double sx = std::hypot(m[0], m[1], m[2]), sy = std::hypot(m[4], m[5], m[6]),
                 sz = std::hypot(m[8], m[9], m[10]);
    if (!(sx > 1e-12 && sy > 1e-12 && sz > 1e-12) || !std::isfinite(sx + sy + sz))
        return false;
    const double a = m[0] / sx, b = m[4] / sy, c = m[8] / sz, d = m[1] / sx, e = m[5] / sy, f = m[9] / sz,
                 g = m[2] / sx, h = m[6] / sy, i = m[10] / sz;
    if (std::max({std::abs(a * b + d * e + g * h), std::abs(a * c + d * f + g * i),
                  std::abs(b * c + e * f + h * i)}) > 1e-5)
        return false;
    const double det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (!(det > 0) || !std::isfinite(det))
        return false;
    physics::Quaternion q{};
    double t;
    const double tr = a + e + i;
    if (tr > 0) {
        t = .5 / std::sqrt(tr + 1);
        q[3] = .25 / t;
        q[0] = (h - f) * t;
        q[1] = (c - g) * t;
        q[2] = (d - b) * t;
    } else if (a > e && a > i) {
        t = 2 * std::sqrt(1 + a - e - i);
        q[3] = (h - f) / t;
        q[0] = .25 * t;
        q[1] = (b + d) / t;
        q[2] = (c + g) / t;
    } else if (e > i) {
        t = 2 * std::sqrt(1 + e - a - i);
        q[3] = (c - g) / t;
        q[0] = (b + d) / t;
        q[1] = .25 * t;
        q[2] = (f + h) / t;
    } else {
        t = 2 * std::sqrt(1 + i - a - e);
        q[3] = (d - b) / t;
        q[0] = (c + g) / t;
        q[1] = (f + h) / t;
        q[2] = .25 * t;
    }
    const double n = std::hypot(std::hypot(q[0], q[1]), std::hypot(q[2], q[3]));
    if (!(n > 0) || !std::isfinite(n))
        return false;
    for (auto &v : q)
        v /= n;
    out = q;
    return true;
}
} // namespace wild::motion
