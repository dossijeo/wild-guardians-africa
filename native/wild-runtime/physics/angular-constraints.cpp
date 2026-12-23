#include "hinge.h"
#include <algorithm>
#include <cmath>

namespace wild::physics {
namespace {
double dot(const Point &a, const Point &b) noexcept { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
bool finite(const Point &p) noexcept {
    return std::isfinite(p[0]) && std::isfinite(p[1]) && std::isfinite(p[2]);
}
} // namespace
bool prepareAngles(const RigidBody &a, const RigidBody &b, const HingeSetup &hinge, HingeRows &out,
                   SolverStep step) noexcept {
    if (!std::isfinite(hinge.low) || !std::isfinite(hinge.high) || hinge.low > hinge.high)
        return false;
    Quaternion qa = a.pose.orientation, qb = b.pose.orientation, fa = hinge.f1, fb = hinge.f2;
    if (!impact_rotation_detail::normalize(qa) || !impact_rotation_detail::normalize(qb) ||
        !impact_rotation_detail::normalize(fa) || !impact_rotation_detail::normalize(fb))
        return false;
    qa = impact_rotation_detail::product(qa, fa);
    qb = impact_rotation_detail::product(qb, fb);
    if (!impact_rotation_detail::normalize(qa) || !impact_rotation_detail::normalize(qb))
        return false;
    Quaternion inv{-qa[0], -qa[1], -qa[2], qa[3]};
    Quaternion rel = impact_rotation_detail::product(inv, qb);
    if (!impact_rotation_detail::normalize(rel))
        return false;
    if (rel[3] < 0)
        for (double &v : rel)
            v = -v;
    const double vx = rel[0], vy = rel[1], vz = rel[2], vn = std::hypot(vx, vy, vz);
    const double angle = 2 * std::atan2(vn, rel[3]), factor = vn > 1e-12 ? angle / vn : 2;
    double twist = 2 * std::atan2(vx, rel[3]);
    const double pi = std::acos(-1.0);
    if (twist > pi)
        twist -= 2 * pi;
    else if (twist < -pi)
        twist += 2 * pi;
    if (!std::isfinite(factor) || !std::isfinite(twist))
        return false;
    HingeRows result{};
    const Point bases[3] = {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}};
    for (int i = 0; i < 3; i++) {
        auto &row = result.angles[i];
        row = {};
        row.axis = rotateVector(qa, bases[i]);
        row.responseA = worldInverseInertia(a, row.axis);
        row.responseB = worldInverseInertia(b, row.axis);
        const double denom = dot(row.axis, row.responseA) + dot(row.axis, row.responseB);
        if (!finite(row.axis) || !finite(row.responseA) || !finite(row.responseB) || !std::isfinite(denom) ||
            !(denom > 1e-15))
            return false;
        row.inverse = 1 / denom;
        row.target = i == 1   ? -.2 * vy * factor / interval(step)
                     : i == 2 ? -.2 * vz * factor / interval(step)
                              : 0;
        if (!std::isfinite(row.inverse) || !std::isfinite(row.target))
            return false;
    }
    const double dt = interval(step);
    result.speedLow = (hinge.low - twist) / dt * (twist < hinge.low ? .2 : 1.0);
    result.speedHigh = (hinge.high - twist) / dt * (twist > hinge.high ? .2 : 1.0);
    if (!std::isfinite(result.speedLow) || !std::isfinite(result.speedHigh))
        return false;
    out.angles = result.angles;
    out.speedLow = result.speedLow;
    out.speedHigh = result.speedHigh;
    return true;
}
void solveAngles(RigidBody &a, RigidBody &b, const HingeRows &rows, bool damp, SolverStep step) noexcept {
    for (int i = 0; i < 3; i++) {
        const auto &row = rows.angles[i];
        Point rel{b.angular[0] - a.angular[0], b.angular[1] - a.angular[1], b.angular[2] - a.angular[2]};
        const double speed = dot(rel, row.axis);
        double target = row.target;
        if (i == 0) {
            target = std::max(rows.speedLow, std::min(rows.speedHigh, speed));
            if (damp)
                target =
                    std::max(rows.speedLow, std::min(rows.speedHigh, target / (1 + 2.5 * interval(step))));
        }
        const double impulse = (target - speed) * row.inverse;
        for (int k = 0; k < 3; k++) {
            a.angular[k] -= row.responseA[k] * impulse;
            b.angular[k] += row.responseB[k] * impulse;
        }
    }
}
} // namespace wild::physics
