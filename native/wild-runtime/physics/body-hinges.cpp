#include "body-launch.h"
#include <cmath>

namespace wild::physics {
namespace {
Point rotate(const Point &v, const Quaternion &q) noexcept {
    const double x = 2 * (q[1] * v[2] - q[2] * v[1]), y = 2 * (q[2] * v[0] - q[0] * v[2]),
                 z = 2 * (q[0] * v[1] - q[1] * v[0]);
    return {v[0] + q[3] * x + q[1] * z - q[2] * y, v[1] + q[3] * y + q[2] * x - q[0] * z,
            v[2] + q[3] * z + q[0] * y - q[1] * x};
}
Quaternion inverse(Quaternion q) noexcept {
    q[0] = -q[0];
    q[1] = -q[1];
    q[2] = -q[2];
    return q;
}
} // namespace
bool prepareHinges(const BodyFrame &frame, const Links &links, const LinkSpecs &specs, const Parts &parts,
                   double heading, Hinges &out) noexcept {
    if (!std::isfinite(heading) || links[0].parent != -1)
        return false;
    Hinges result{};
    const double r = std::sqrt(.5);
    const Quaternion yaw{0, std::sin(heading * .5), 0, std::cos(heading * .5)};
    for (std::size_t i = 1; i < links.size(); i++) {
        const int parent = links[i].parent;
        if (parent < 0 || static_cast<std::size_t>(parent) >= i || !std::isfinite(specs[i].low) ||
            !std::isfinite(specs[i].high) || specs[i].low > specs[i].high)
            return false;
        Quaternion axis;
        switch (specs[i].axis) {
        case 'x':
            axis = {0, 0, 0, 1};
            break;
        case 'y':
            axis = {0, 0, r, r};
            break;
        case 'z':
            axis = {0, -r, 0, r};
            break;
        default:
            return false;
        }
        Quaternion pq = parts[parent].body.orientation, cq = parts[i].body.orientation;
        if (!impact_rotation_detail::normalize(pq) || !impact_rotation_detail::normalize(cq))
            return false;
        Point a{}, b{};
        for (int k = 0; k < 3; k++) {
            if (!std::isfinite(frame[i].start[k]) || !std::isfinite(parts[parent].body.center[k]) ||
                !std::isfinite(parts[i].body.center[k]))
                return false;
            a[k] = frame[i].start[k] - parts[parent].body.center[k];
            b[k] = frame[i].start[k] - parts[i].body.center[k];
        }
        auto &dst = result[i - 1];
        dst.parent = parent;
        dst.a1 = rotate(a, inverse(pq));
        dst.a2 = rotate(b, inverse(cq));
        const Quaternion target = impact_rotation_detail::product(yaw, axis);
        dst.f1 = impact_rotation_detail::product(inverse(pq), target);
        dst.f2 = impact_rotation_detail::product(inverse(cq), target);
        if (!impact_rotation_detail::normalize(dst.f1) || !impact_rotation_detail::normalize(dst.f2))
            return false;
        for (double v : dst.a1)
            if (!std::isfinite(v))
                return false;
        for (double v : dst.a2)
            if (!std::isfinite(v))
                return false;
        dst.low = specs[i].low;
        dst.high = specs[i].high;
    }
    out = result;
    return true;
}
} // namespace wild::physics
