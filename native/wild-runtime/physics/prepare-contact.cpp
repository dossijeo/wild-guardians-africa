#include "plane-contact.h"
#include <algorithm>
#include <cmath>
namespace wild::physics {
namespace {
double dot(const Point &a, const Point &b) noexcept { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
Point cross(const Point &a, const Point &b) noexcept {
    return {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
}
bool finite(const Point &a) noexcept {
    return std::isfinite(a[0]) && std::isfinite(a[1]) && std::isfinite(a[2]);
}
} // namespace
bool prepareContact(const RigidBody &body, const PartSetup &part, const CollisionVolume &volume,
                    const GroundPlane &plane, PlaneContact &out, SolverStep step) noexcept {
    PartSetup current = part;
    current.body = body.pose;
    Point point{}, direction{-plane.normal[0], -plane.normal[1], -plane.normal[2]};
    if (!supportPoint(current, volume, direction, point))
        return false;
    return prepareContactAt(body, point, plane, out, step);
}
bool prepareContactAt(const RigidBody &body, const Point &point, const GroundPlane &plane, PlaneContact &out,
                      SolverStep step) noexcept {
    if (!finite(point) || !finite(plane.normal) || std::abs(dot(plane.normal, plane.normal) - 1) > 1e-6 ||
        !std::isfinite(plane.height) || !std::isfinite(plane.skin) || plane.skin < 0 ||
        !std::isfinite(plane.friction) || plane.friction < 0 || !std::isfinite(plane.restitution) ||
        plane.restitution < 0 || plane.restitution > 1 || !std::isfinite(body.inverseMass) ||
        body.inverseMass <= 0 || !finite(body.linear) || !finite(body.angular) || !finite(body.pose.center) ||
        !finite(body.localCenter))
        return false;
    double qnorm = 0;
    for (double v : body.pose.orientation) {
        if (!std::isfinite(v))
            return false;
        qnorm += v * v;
    }
    if (std::abs(qnorm - 1) > 1e-6)
        return false;
    for (double v : body.inverseInertia)
        if (!std::isfinite(v))
            return false;
    const auto center = worldCenter(body);
    Point r{};
    for (int i = 0; i < 3; i++)
        r[i] = point[i] - center[i];
    Point basis = std::abs(plane.normal[1]) < .9 ? Point{0, 1, 0} : Point{1, 0, 0};
    Point tangent = cross(basis, plane.normal);
    const double len = std::sqrt(dot(tangent, tangent));
    if (!std::isfinite(len) || len <= 0)
        return false;
    for (double &x : tangent)
        x /= len;
    PlaneContact next{};
    next.mu = plane.friction;
    next.gap = dot(plane.normal, point) - plane.height - plane.skin;
    auto row = [&](ConstraintRow &value, const Point &axis) {
        value.axis = axis;
        value.armA = cross(r, axis);
        value.responseA = worldInverseInertia(body, value.armA);
        const double den = body.inverseMass + dot(value.armA, value.responseA);
        if (!finite(value.armA) || !finite(value.responseA) || !std::isfinite(den) || den <= 0)
            return false;
        value.inverse = 1 / den;
        return std::isfinite(value.inverse);
    };
    if (!std::isfinite(next.gap) || !row(next.normal, plane.normal) || !row(next.t1, tangent) ||
        !row(next.t2, cross(plane.normal, tangent)))
        return false;
    const double speed = dot(body.linear, plane.normal) + dot(body.angular, next.normal.armA);
    if (!std::isfinite(speed))
        return false;
    next.normal.target =
        next.gap > 0 ? -next.gap / interval(step) : std::min(2.0, -.2 * next.gap / interval(step));
    if (next.gap <= 0 && speed < -1)
        next.normal.target = std::max(next.normal.target, -plane.restitution * speed);
    if (!std::isfinite(next.normal.target))
        return false;
    out = next;
    return true;
}
} // namespace wild::physics
