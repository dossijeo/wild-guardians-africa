#pragma once
#include "impact.h"
#include "../motion/pose.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <limits>

namespace wild::physics {
using Quaternion = std::array<double, 4>;
namespace impact_rotation_detail {
inline bool normalize(Quaternion &q) noexcept {
    const double n = std::hypot(std::hypot(q[0], q[1]), std::hypot(q[2], q[3]));
    if (!(n > 0) || !std::isfinite(n))
        return false;
    for (auto &v : q)
        v /= n;
    return true;
}
inline Quaternion product(const Quaternion &a, const Quaternion &b) noexcept {
    return {a[0] * b[3] + a[3] * b[0] + a[1] * b[2] - a[2] * b[1],
            a[1] * b[3] + a[3] * b[1] + a[2] * b[0] - a[0] * b[2],
            a[2] * b[3] + a[3] * b[2] + a[0] * b[1] - a[1] * b[0],
            a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]};
}
inline Quaternion axis(int i, double angle) noexcept {
    Quaternion q{0, 0, 0, std::cos(angle)};
    q[i] = std::sin(angle);
    return q;
}
inline bool valid(const motion::Transform &t, const Response &r) noexcept {
    for (double v : t.v)
        if (!std::isfinite(v))
            return false;
    return t.v[7] > 0 && t.v[8] > 0 && t.v[9] > 0 && std::isfinite(r.pitch) && std::isfinite(r.roll) &&
           std::isfinite(r.yaw) && std::isfinite(r.blend);
}
inline Quaternion rotation(const motion::Transform &t) noexcept { return {t.v[3], t.v[4], t.v[5], t.v[6]}; }
inline bool slerp(Quaternion a, Quaternion b, double t, Quaternion &out) noexcept {
    if (!normalize(a) || !normalize(b))
        return false;
    double dot = 0;
    for (int i = 0; i < 4; i++)
        dot += a[i] * b[i];
    if (dot < 0) {
        dot = -dot;
        for (auto &v : b)
            v = -v;
    }
    dot = std::min(1.0, dot);
    double x = 1 - t, y = t;
    if (1 - dot * dot > std::numeric_limits<double>::epsilon()) {
        const double theta = std::acos(dot), s = std::sin(theta);
        x = std::sin((1 - t) * theta) / s;
        y = std::sin(t * theta) / s;
    }
    for (int i = 0; i < 4; i++)
        out[i] = a[i] * x + b[i] * y;
    return normalize(out);
}
inline void write(motion::Transform &t, const Quaternion &q) noexcept {
    for (int i = 0; i < 4; i++)
        t.v[i + 3] = q[i];
}
} // namespace impact_rotation_detail
inline bool blendImpact(motion::Transform &bone, const Quaternion &captured, bool reactive,
                        const Response &response) noexcept {
    using namespace impact_rotation_detail;
    if (!valid(bone, response))
        return false;
    Quaternion base = rotation(bone), q;
    const double blend = std::max(0.0, std::min(1.0, response.blend));
    if (!slerp(captured, base, blend, q))
        return false;
    if (reactive) {
        q = product(q, axis(0, response.pitch * .325));
        q = product(q, axis(2, -response.roll * .325));
        q = product(q, axis(1, response.yaw * .5));
    }
    if (!normalize(q))
        return false;
    write(bone, q);
    return true;
}
inline bool rotateImpactModel(motion::Transform &model, const Response &response) noexcept {
    using namespace impact_rotation_detail;
    if (!valid(model, response))
        return false;
    Quaternion q = rotation(model);
    if (!normalize(q))
        return false;
    q = product(axis(0, response.pitch * .125), q);
    q = product(axis(2, response.roll * .125), q);
    if (!normalize(q))
        return false;
    write(model, q);
    return true;
}
} // namespace wild::physics
