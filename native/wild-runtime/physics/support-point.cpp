#include "fitted-launch.h"
#include <cmath>
#include <limits>

namespace wild::physics {
namespace {
Point rotateSupport(const Point &v, const Quaternion &q) noexcept {
    const double x = 2 * (q[1] * v[2] - q[2] * v[1]), y = 2 * (q[2] * v[0] - q[0] * v[2]),
                 z = 2 * (q[0] * v[1] - q[1] * v[0]);
    return {v[0] + q[3] * x + q[1] * z - q[2] * y, v[1] + q[3] * y + q[2] * x - q[0] * z,
            v[2] + q[3] * z + q[0] * y - q[1] * x};
}
} // namespace
bool supportPoint(const PartSetup &part, const CollisionVolume &volume, const Point &direction,
                  Point &world) noexcept {
    for (double v : direction)
        if (!std::isfinite(v))
            return false;
    for (double v : part.body.center)
        if (!std::isfinite(v))
            return false;
    const double len = std::hypot(direction[0], direction[1], direction[2]);
    if (!(len > 0) || !std::isfinite(len))
        return false;
    Quaternion q = part.body.orientation;
    if (!impact_rotation_detail::normalize(q))
        return false;
    Quaternion inverse{-q[0], -q[1], -q[2], q[3]};
    const Point localDirection =
        rotateSupport({direction[0] / len, direction[1] / len, direction[2] / len}, inverse);
    Point local{};
    if (volume.samples == 0) {
        if (!std::isfinite(part.radius) || part.radius <= 0 || !std::isfinite(part.halfHeight) ||
            part.halfHeight < 0)
            return false;
        local = {part.radius * localDirection[0],
                 part.radius * localDirection[1] +
                     (localDirection[1] >= 0 ? part.halfHeight : -part.halfHeight),
                 part.radius * localDirection[2]};
    } else {
        if (volume.samples < 8 || !std::isfinite(volume.radius) || volume.radius <= 0 ||
            !std::isfinite(volume.halfHeight) || volume.halfHeight < 0)
            return false;
        double best = -std::numeric_limits<double>::infinity();
        for (const auto &p : volume.hull) {
            for (double v : p)
                if (!std::isfinite(v))
                    return false;
            const double score =
                p[0] * localDirection[0] + p[1] * localDirection[1] + p[2] * localDirection[2];
            if (!std::isfinite(score))
                return false;
            if (score > best) {
                best = score;
                local = p;
            }
        }
    }
    Point result = rotateSupport(local, q);
    for (int k = 0; k < 3; k++) {
        result[k] += part.body.center[k];
        if (!std::isfinite(result[k]))
            return false;
    }
    world = result;
    return true;
}
} // namespace wild::physics
