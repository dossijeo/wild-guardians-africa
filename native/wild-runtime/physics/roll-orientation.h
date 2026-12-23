#pragma once
#include "impact-rotation.h"
#include <array>
#include <cmath>

namespace wild::physics {
struct RollOrientation {
    Quaternion target{};
    double yaw = 0;
};
// Quaternions are segment-root world rotations, xyzw. Publish only on success.
inline bool rollOrientation(const Quaternion &fallen, const Quaternion &preview,
                            RollOrientation &out) noexcept {
    Quaternion f = fallen, p = preview;
    using namespace impact_rotation_detail;
    if (!normalize(f) || !normalize(p))
        return false;
    auto axisY = [](const Quaternion &q) noexcept -> std::array<double, 3> {
        return {2 * (q[0] * q[1] - q[2] * q[3]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]),
                2 * (q[1] * q[2] + q[0] * q[3])};
    };
    const auto a = axisY(f), b = axisY(p);
    const double ah = std::hypot(a[0], a[2]), bh = std::hypot(b[0], b[2]);
    if (!std::isfinite(ah) || !std::isfinite(bh))
        return false;
    RollOrientation next{p, 0};
    if (ah > .25 && bh > .25) {
        next.yaw = std::atan2(a[0], a[2]) - std::atan2(b[0], b[2]);
        if (!std::isfinite(next.yaw))
            return false;
        next.target = product(axis(1, next.yaw * .5), p);
        if (!normalize(next.target))
            return false;
    }
    out = next;
    return true;
}
} // namespace wild::physics
