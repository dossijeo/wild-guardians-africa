#include "rigid-body.h"
#include <algorithm>
#include <cmath>
namespace wild::physics {
Point rotateVector(const Quaternion &q, const Point &v) noexcept {
    const double tx = 2 * (q[1] * v[2] - q[2] * v[1]), ty = 2 * (q[2] * v[0] - q[0] * v[2]),
                 tz = 2 * (q[0] * v[1] - q[1] * v[0]);
    return {v[0] + q[3] * tx + q[1] * tz - q[2] * ty, v[1] + q[3] * ty + q[2] * tx - q[0] * tz,
            v[2] + q[3] * tz + q[0] * ty - q[1] * tx};
}
Point worldCenter(const RigidBody &b) noexcept {
    auto p = rotateVector(b.pose.orientation, b.localCenter);
    for (int i = 0; i < 3; i++)
        p[i] += b.pose.center[i];
    return p;
}
Point worldInverseInertia(const RigidBody &b, const Point &v) noexcept {
    auto inv = b.pose.orientation;
    inv[0] = -inv[0];
    inv[1] = -inv[1];
    inv[2] = -inv[2];
    auto p = rotateVector(inv, v);
    const auto &m = b.inverseInertia;
    Point q{m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2],
            m[6] * p[0] + m[7] * p[1] + m[8] * p[2]};
    return rotateVector(b.pose.orientation, q);
}
bool startBody(const PartSetup &part, const BodyMass &mass, const Point &velocity, const Point &torque,
               RigidBody &out) noexcept {
    if (!std::isfinite(part.mass) || part.mass <= 0 || !std::isfinite(mass.mass) || mass.mass <= 0 ||
        std::abs(part.mass - mass.mass) > 1e-9 * std::max(part.mass, mass.mass) ||
        !std::isfinite(part.angularDamping) || part.angularDamping < 0)
        return false;
    for (double v : part.body.center)
        if (!std::isfinite(v))
            return false;
    for (double v : mass.center)
        if (!std::isfinite(v))
            return false;
    for (double v : velocity)
        if (!std::isfinite(v))
            return false;
    for (double v : torque)
        if (!std::isfinite(v))
            return false;
    auto q = part.body.orientation;
    if (!impact_rotation_detail::normalize(q))
        return false;
    const auto &a = mass.inertia;
    for (double v : a)
        if (!std::isfinite(v))
            return false;
    const double scale = std::max({1.0, std::abs(a[1]), std::abs(a[2]), std::abs(a[3]), std::abs(a[5]),
                                   std::abs(a[6]), std::abs(a[7])});
    if (std::abs(a[1] - a[3]) > 1e-10 * scale || std::abs(a[2] - a[6]) > 1e-10 * scale ||
        std::abs(a[5] - a[7]) > 1e-10 * scale)
        return false;
    const double b = (a[1] + a[3]) / 2, c = (a[2] + a[6]) / 2, e = (a[5] + a[7]) / 2,
                 d = a[0] * (a[4] * a[8] - e * e) - b * (b * a[8] - e * c) + c * (b * e - a[4] * c);
    if (!(a[0] > 0 && a[0] * a[4] - b * b > 0 && d > 0) || !std::isfinite(d))
        return false;
    RigidBody value{};
    value.pose = part.body;
    value.pose.orientation = q;
    value.localCenter = mass.center;
    value.linear = velocity;
    value.inverseMass = 1 / mass.mass;
    value.angularDamping = part.angularDamping;
    value.inverseInertia = {(a[4] * a[8] - e * e) / d, (c * e - b * a[8]) / d,    (b * e - c * a[4]) / d,
                            (c * e - b * a[8]) / d,    (a[0] * a[8] - c * c) / d, (b * c - a[0] * e) / d,
                            (b * e - c * a[4]) / d,    (b * c - a[0] * e) / d,    (a[0] * a[4] - b * b) / d};
    for (double v : value.inverseInertia)
        if (!std::isfinite(v))
            return false;
    value.angular = worldInverseInertia(value, torque);
    for (double v : value.angular)
        if (!std::isfinite(v))
            return false;
    for (double v : worldCenter(value))
        if (!std::isfinite(v))
            return false;
    if (!std::isfinite(value.inverseMass))
        return false;
    out = value;
    return true;
}
} // namespace wild::physics
