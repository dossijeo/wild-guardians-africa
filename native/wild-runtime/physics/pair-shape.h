#pragma once
#include "fall.h"
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::physics {
// Segment endpoints and radius are world-space. Bounds include the radius.
struct PairShape {
    Point lo{}, hi{}, a{}, b{};
    double radius = 0;
};
struct PairContact {
    Point point{}, normal{};
    double depth = 0;
};
namespace pair_shape_detail {
inline Point sub(const Point &a, const Point &b) noexcept { return {a[0] - b[0], a[1] - b[1], a[2] - b[2]}; }
inline Point add(const Point &a, const Point &b) noexcept { return {a[0] + b[0], a[1] + b[1], a[2] + b[2]}; }
inline Point mul(const Point &a, double s) noexcept { return {a[0] * s, a[1] * s, a[2] * s}; }
inline double dot(const Point &a, const Point &b) noexcept { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
inline bool finite(const Point &v) noexcept {
    return std::isfinite(v[0]) && std::isfinite(v[1]) && std::isfinite(v[2]);
}
inline double clamp(double t) noexcept { return std::max(0., std::min(1., t)); }
} // namespace pair_shape_detail
inline bool pairShape(const RigidBody &body, const PartSetup &part, const CollisionVolume &volume,
                      PairShape &out) noexcept {
    using namespace pair_shape_detail;
    if (!finite(body.pose.center) || (volume.samples && volume.samples < 8))
        return false;
    const double radius = volume.samples ? volume.radius : part.radius,
                 half = volume.samples ? volume.halfHeight : part.halfHeight;
    const Point offset = volume.samples ? volume.offset : Point{};
    if (!finite(offset) || !std::isfinite(radius) || radius <= 0 || !std::isfinite(half) || half < 0)
        return false;
    auto q = body.pose.orientation;
    const double qn = std::sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    if (!(qn > 0) || !std::isfinite(qn))
        return false;
    for (auto &v : q)
        v /= qn;
    const Point center = add(body.pose.center, rotateVector(q, offset)), axis = rotateVector(q, {0, half, 0});
    PairShape result{};
    result.a = sub(center, axis);
    result.b = add(center, axis);
    result.radius = radius;
    if (!finite(result.a) || !finite(result.b))
        return false;
    for (int i = 0; i < 3; ++i) {
        result.lo[i] = std::min(result.a[i], result.b[i]) - radius;
        result.hi[i] = std::max(result.a[i], result.b[i]) + radius;
    }
    if (!finite(result.lo) || !finite(result.hi))
        return false;
    out = result;
    return true;
}
// Returns true only for strictly positive penetration. Invalid input and no
// overlap both return false; out is left unchanged in either case.
inline bool pairOverlap(const PairShape &a, const PairShape &b, PairContact &out) noexcept {
    using namespace pair_shape_detail;
    if (!finite(a.a) || !finite(a.b) || !finite(b.a) || !finite(b.b) || !finite(a.lo) || !finite(a.hi) ||
        !finite(b.lo) || !finite(b.hi) || !std::isfinite(a.radius) || !std::isfinite(b.radius) ||
        a.radius <= 0 || b.radius <= 0)
        return false;
    for (int i = 0; i < 3; ++i) {
        if (a.lo[i] > a.hi[i] || b.lo[i] > b.hi[i])
            return false;
        if (a.hi[i] <= b.lo[i] || b.hi[i] <= a.lo[i])
            return false;
    }
    const Point u = sub(a.b, a.a), v = sub(b.b, b.a), w = sub(a.a, b.a);
    const double aa = dot(u, u), ee = dot(v, v), bb = dot(u, v), cc = dot(u, w), ff = dot(v, w);
    if (!std::isfinite(aa) || !std::isfinite(ee) || !std::isfinite(bb) || !std::isfinite(cc) ||
        !std::isfinite(ff))
        return false;
    double s = 0, t = 0;
    if (aa == 0 && ee == 0) {
    } else if (aa == 0)
        t = clamp(ff / ee);
    else if (ee == 0)
        s = clamp(-cc / aa);
    else {
        const double denom = aa * ee - bb * bb;
        if (!std::isfinite(denom))
            return false;
        if (denom > std::numeric_limits<double>::epsilon() * aa * ee)
            s = clamp((bb * ff - cc * ee) / denom);
        t = (bb * s + ff) / ee;
        if (t < 0) {
            t = 0;
            s = clamp(-cc / aa);
        } else if (t > 1) {
            t = 1;
            s = clamp((bb - cc) / aa);
        }
    }
    const Point pa = add(a.a, mul(u, s)), pb = add(b.a, mul(v, t)), delta = sub(pb, pa);
    const double dist = std::hypot(delta[0], delta[1], delta[2]), sum = a.radius + b.radius;
    if (!std::isfinite(dist) || !std::isfinite(sum) || !(dist < sum))
        return false;
    Point n{};
    if (dist > 0)
        n = mul(delta, 1. / dist);
    else {
        // Deterministic perpendicular to a nondegenerate axis; +X for two points.
        const Point axis = aa > 0 ? u : v;
        const double len = std::hypot(axis[0], axis[1], axis[2]);
        if (len > 0 && std::isfinite(len)) {
            const Point unit = mul(axis, 1. / len);
            const Point basis =
                std::abs(unit[0]) <= std::abs(unit[1]) && std::abs(unit[0]) <= std::abs(unit[2])
                    ? Point{1, 0, 0}
                : std::abs(unit[1]) <= std::abs(unit[2]) ? Point{0, 1, 0}
                                                         : Point{0, 0, 1};
            n = {unit[1] * basis[2] - unit[2] * basis[1], unit[2] * basis[0] - unit[0] * basis[2],
                 unit[0] * basis[1] - unit[1] * basis[0]};
            n = mul(n, 1. / std::hypot(n[0], n[1], n[2]));
        } else
            n = {1, 0, 0};
    }
    const Point point = mul(add(add(pa, mul(n, a.radius)), sub(pb, mul(n, b.radius))), .5);
    const double depth = sum - dist;
    if (!finite(n) || !finite(point) || !std::isfinite(depth) || depth <= 0)
        return false;
    out = {point, n, depth};
    return true;
}
} // namespace wild::physics
