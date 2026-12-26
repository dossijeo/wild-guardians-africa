#pragma once
#include "pair-shape.h"
#include <algorithm>
#include <cmath>

namespace wild::physics {
inline bool applyPairImpulse(RigidBody &a, RigidBody &b, const PairContact &contact) noexcept {
    if (&a == &b || !std::isfinite(contact.depth) || contact.depth < 0 || !std::isfinite(a.inverseMass) ||
        !std::isfinite(b.inverseMass) || !(a.inverseMass > 0) || !(b.inverseMass > 0))
        return false;
    auto finite = [](const auto &v) {
        for (double x : v)
            if (!std::isfinite(x))
                return false;
        return true;
    };
    if (!finite(contact.point) || !finite(contact.normal) || !finite(a.pose.center) ||
        !finite(b.pose.center) || !finite(a.pose.orientation) || !finite(b.pose.orientation) ||
        !finite(a.localCenter) || !finite(b.localCenter) || !finite(a.linear) || !finite(b.linear) ||
        !finite(a.angular) || !finite(b.angular) || !finite(a.inverseInertia) || !finite(b.inverseInertia))
        return false;
    auto dot = [](const Point &x, const Point &y) { return x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; };
    auto cross = [](const Point &x, const Point &y) -> Point {
        return {x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]};
    };
    auto sub = [](const Point &x, const Point &y) -> Point {
        return {x[0] - y[0], x[1] - y[1], x[2] - y[2]};
    };
    const double n2 = dot(contact.normal, contact.normal);
    auto normq = [](const Quaternion &q) { return q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]; };
    if (!std::isfinite(n2) || std::abs(n2 - 1) > 1e-5 || std::abs(normq(a.pose.orientation) - 1) > 1e-5 ||
        std::abs(normq(b.pose.orientation) - 1) > 1e-5)
        return false;
    RigidBody x = a, y = b;
    const Point ca = worldCenter(x), cb = worldCenter(y), ra = sub(contact.point, ca),
                rb = sub(contact.point, cb);
    if (!finite(ca) || !finite(cb) || !finite(ra) || !finite(rb))
        return false;
    const double mass = x.inverseMass + y.inverseMass;
    auto velocity = [&]() {
        auto va = cross(x.angular, ra), vb = cross(y.angular, rb);
        Point result{};
        for (int k = 0; k < 3; ++k)
            result[k] = y.linear[k] + vb[k] - x.linear[k] - va[k];
        return result;
    };
    auto effective = [&](const Point &axis) {
        const auto aa = cross(ra, axis), bb = cross(rb, axis);
        return mass + dot(aa, worldInverseInertia(x, aa)) + dot(bb, worldInverseInertia(y, bb));
    };
    auto apply = [&](const Point &axis, double magnitude) {
        Point ja = cross(ra, axis), jb = cross(rb, axis);
        ja = worldInverseInertia(x, ja);
        jb = worldInverseInertia(y, jb);
        for (int k = 0; k < 3; ++k) {
            x.linear[k] -= axis[k] * magnitude * x.inverseMass;
            y.linear[k] += axis[k] * magnitude * y.inverseMass;
            x.angular[k] -= ja[k] * magnitude;
            y.angular[k] += jb[k] * magnitude;
        }
    };
    const double kn = effective(contact.normal), vn = dot(velocity(), contact.normal);
    if (!std::isfinite(mass) || !std::isfinite(kn) || kn <= 0 || !std::isfinite(vn))
        return false;
    // Correct overlap with a bounded separating speed, never by moving
    // individual links outside their constraints. Do not bounce if separating.
    const double bias = std::min(.28, .14 * std::max(0., contact.depth - .002) / FixedStep::seconds);
    const double normalImpulse = vn <= 0 ? (bias - vn) / kn : 0;
    if (!std::isfinite(normalImpulse))
        return false;
    if (normalImpulse > 0) {
        apply(contact.normal, normalImpulse);
        const Point v = velocity();
        const double along = dot(v, contact.normal);
        Point tangent{v[0] - along * contact.normal[0], v[1] - along * contact.normal[1],
                      v[2] - along * contact.normal[2]};
        const double speed = std::hypot(tangent[0], tangent[1], tangent[2]);
        if (!std::isfinite(speed))
            return false;
        if (speed > 1e-12) {
            for (double &t : tangent)
                t /= speed;
            const double kt = effective(tangent);
            if (!std::isfinite(kt) || kt <= 0)
                return false;
            apply(tangent, -std::min(speed / kt, .4 * normalImpulse));
        }
    }
    if (!finite(x.linear) || !finite(y.linear) || !finite(x.angular) || !finite(y.angular))
        return false;
    a = x;
    b = y;
    return true;
}
} // namespace wild::physics
