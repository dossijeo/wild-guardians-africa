#include "rise-ground.h"
#include "local-rotation.h"
#include <algorithm>
#include <cmath>

namespace wild::motion {
namespace {
double smooth(double x) noexcept {
    x = std::clamp(x, 0.0, 1.0);
    return x * x * (3 - 2 * x);
}
bool valid(const Transform &t) noexcept {
    for (double v : t.v)
        if (!std::isfinite(v))
            return false;
    return true;
}
} // namespace
bool orientRise(Transform &hip, const Matrix &parent, const Matrix &worldHip,
                const std::array<double, 3> &origin, double age, double clipDuration,
                animation::Surface surface, void *context) noexcept {
    if (!valid(hip) || !surface || !std::isfinite(age) || age < 0 || !std::isfinite(clipDuration) ||
        clipDuration <= 0)
        return false;
    for (double v : origin)
        if (!std::isfinite(v))
            return false;
    for (double v : worldHip.v)
        if (!std::isfinite(v))
            return false;
    physics::Quaternion parentQ{}, worldQ{};
    if (!localRotation(parent, parentQ) || !localRotation(worldHip, worldQ))
        return false;
    const double t = std::min(age, 4.05), entry = smooth(t / .65), exit = smooth((t - .65 - 3.1) / .3),
                 clipTime = std::clamp((t - .65) / 3.1, 0.0, 1.0) * clipDuration,
                 weight = entry * (1 - exit) * (1 - smooth((clipTime - 2) / 4));
    if (!std::isfinite(weight))
        return false;
    if (weight <= 0)
        return true;
    const double x = worldHip.v[12] + origin[0], z = worldHip.v[14] + origin[2];
    if (!std::isfinite(x) || !std::isfinite(z))
        return false;
    double xp, xm, zp, zm;
    try {
        xp = surface(context, x + .6, z), xm = surface(context, x - .6, z), zp = surface(context, x, z + .6),
        zm = surface(context, x, z - .6);
    } catch (...) {
        return false;
    }
    if (!std::isfinite(xp) || !std::isfinite(xm) || !std::isfinite(zp) || !std::isfinite(zm))
        return false;
    const double dx = (xp - xm) / 1.2, dz = (zp - zm) / 1.2, n = std::hypot(dx, 1.0, dz);
    if (!std::isfinite(n) || n <= 0)
        return false;
    const double nx = -dx / n, ny = 1 / n, nz = -dz / n;
    physics::Quaternion tilt{nz, 0, -nx, 1 + ny};
    using namespace physics::impact_rotation_detail;
    if (!normalize(tilt))
        return false;
    const double angle = 2 * std::acos(std::min(1.0, std::abs(tilt[3])));
    physics::Quaternion applied{};
    if (!slerp({0, 0, 0, 1}, tilt, weight * std::min(1.0, .35 / std::max(angle, 1e-6)), applied))
        return false;
    parentQ[0] = -parentQ[0];
    parentQ[1] = -parentQ[1];
    parentQ[2] = -parentQ[2];
    auto result = product(parentQ, product(applied, worldQ));
    if (!normalize(result))
        return false;
    Transform next = hip;
    write(next, result);
    hip = next;
    return true;
}
bool shiftRise(Transform &hip, const Matrix &parent, const std::array<double, 3> &shift) noexcept {
    if (!valid(hip))
        return false;
    for (double v : shift)
        if (!std::isfinite(v))
            return false;
    for (double v : parent.v)
        if (!std::isfinite(v))
            return false;
    const auto &m = parent.v;
    if (std::abs(m[3]) > 1e-8 || std::abs(m[7]) > 1e-8 || std::abs(m[11]) > 1e-8 ||
        std::abs(m[15] - 1) > 1e-8)
        return false;
    const double a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    const double det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (!std::isfinite(det) || std::abs(det) < 1e-18)
        return false;
    const double x = shift[0], y = shift[1], z = shift[2];
    Transform next = hip;
    next.v[0] += ((e * i - f * h) * x + (c * h - b * i) * y + (b * f - c * e) * z) / det;
    next.v[1] += ((f * g - d * i) * x + (a * i - c * g) * y + (c * d - a * f) * z) / det;
    next.v[2] += ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d) * z) / det;
    if (!valid(next))
        return false;
    hip = next;
    return true;
}
bool liftRise(Transform &hip, const Matrix &parent, double dy) noexcept {
    return shiftRise(hip, parent, {0, dy, 0});
}
} // namespace wild::motion
