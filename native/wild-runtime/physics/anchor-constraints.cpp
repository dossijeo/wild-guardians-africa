#include "hinge.h"
#include <cmath>
namespace wild::physics {
namespace {
double dot(const Point &a, const Point &b) noexcept { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
Point cross(const Point &a, const Point &b) noexcept {
    return {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
}
bool finite(const Point &p) noexcept {
    return std::isfinite(p[0]) && std::isfinite(p[1]) && std::isfinite(p[2]);
}
bool valid(const RigidBody &b) noexcept {
    if (!finite(b.pose.center) || !finite(b.localCenter) || !finite(b.linear) || !finite(b.angular) ||
        !std::isfinite(b.inverseMass) || b.inverseMass <= 0)
        return false;
    double n = 0;
    for (double v : b.pose.orientation) {
        if (!std::isfinite(v))
            return false;
        n += v * v;
    }
    if (std::abs(n - 1) > 1e-6)
        return false;
    for (double v : b.inverseInertia)
        if (!std::isfinite(v))
            return false;
    return true;
}
} // namespace
bool prepareAnchors(const RigidBody &a, const RigidBody &b, const HingeSetup &h, HingeRows &out,
                    SolverStep step) noexcept {
    if (!valid(a) || !valid(b) || !finite(h.a1) || !finite(h.a2))
        return false;
    const auto la = rotateVector(a.pose.orientation, h.a1), lb = rotateVector(b.pose.orientation, h.a2),
               ca = worldCenter(a), cb = worldCenter(b);
    Point pa{}, pb{}, ra{}, rb{};
    for (int k = 0; k < 3; k++) {
        pa[k] = a.pose.center[k] + la[k];
        pb[k] = b.pose.center[k] + lb[k];
        ra[k] = pa[k] - ca[k];
        rb[k] = pb[k] - cb[k];
    }
    std::array<ConstraintRow, 3> rows{};
    for (int i = 0; i < 3; i++) {
        auto &r = rows[i];
        r.axis[i] = 1;
        r.armA = cross(ra, r.axis);
        r.armB = cross(rb, r.axis);
        r.responseA = worldInverseInertia(a, r.armA);
        r.responseB = worldInverseInertia(b, r.armB);
        const double denominator =
            a.inverseMass + b.inverseMass + dot(r.armA, r.responseA) + dot(r.armB, r.responseB);
        if (!std::isfinite(denominator) || denominator <= 0 || !finite(r.responseA) || !finite(r.responseB))
            return false;
        r.inverse = 1 / denominator;
        r.target = -.2 * (pb[i] - pa[i]) / interval(step);
        if (!std::isfinite(r.inverse) || !std::isfinite(r.target))
            return false;
    }
    out.anchors = rows;
    return true;
}
void solveAnchors(RigidBody &a, RigidBody &b, const HingeRows &rows) noexcept {
    for (const auto &r : rows.anchors) {
        Point dv{};
        for (int k = 0; k < 3; k++)
            dv[k] = b.linear[k] - a.linear[k];
        const double speed = dot(dv, r.axis) + dot(b.angular, r.armB) - dot(a.angular, r.armA),
                     impulse = (r.target - speed) * r.inverse;
        for (int k = 0; k < 3; k++) {
            a.linear[k] -= r.axis[k] * impulse * a.inverseMass;
            b.linear[k] += r.axis[k] * impulse * b.inverseMass;
            a.angular[k] -= r.responseA[k] * impulse;
            b.angular[k] += r.responseB[k] * impulse;
        }
    }
}
} // namespace wild::physics
