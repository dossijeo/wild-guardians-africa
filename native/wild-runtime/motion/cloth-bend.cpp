#include "rise-cloth.h"
#include "local-rotation.h"
#include <algorithm>
#include <cmath>

namespace wild::motion {
bool bendCloth(Transform &local, const Matrix &parent, const Matrix &world, const ClothPoint &origin,
               const ClothPoint &lowest, double penetration, double weight) noexcept {
    for (double v : local.v)
        if (!std::isfinite(v))
            return false;
    for (double v : origin)
        if (!std::isfinite(v))
            return false;
    for (double v : lowest)
        if (!std::isfinite(v))
            return false;
    if (!std::isfinite(penetration) || !std::isfinite(weight) || weight < 0 || weight > 1)
        return false;
    physics::Quaternion parentQ{}, worldQ{};
    if (!localRotation(parent, parentQ) || !localRotation(world, worldQ))
        return false;
    if (penetration <= 0 || weight == 0)
        return true;
    const double x = lowest[0] - origin[0] - world.v[12], y = lowest[1] - origin[1] - world.v[13],
                 z = lowest[2] - origin[2] - world.v[14], length = std::hypot(x, y, z);
    if (!std::isfinite(length))
        return false;
    if (length < 1e-5)
        return true;
    const double horizontal = std::hypot(x, z);
    const double vertical = std::clamp((y + penetration) / length, -.98, .98);
    const double radial = std::sqrt(1 - vertical * vertical);
    const double fx = x / length, fy = y / length, fz = z / length;
    const double tx = (horizontal > 1e-6 ? x / horizontal : 1) * radial, ty = vertical,
                 tz = (horizontal > 1e-6 ? z / horizontal : 0) * radial;
    physics::Quaternion q{};
    q[3] = 1 + fx * tx + fy * ty + fz * tz;
    if (q[3] < 1e-8) {
        q[3] = 0;
        if (std::abs(fx) > std::abs(fz)) {
            q[0] = -fy;
            q[1] = fx;
            q[2] = 0;
        } else {
            q[0] = 0;
            q[1] = -fz;
            q[2] = fy;
        }
    } else {
        q[0] = fy * tz - fz * ty;
        q[1] = fz * tx - fx * tz;
        q[2] = fx * ty - fy * tx;
    }
    using namespace physics::impact_rotation_detail;
    if (!normalize(q))
        return false;
    const double angle = 2 * std::acos(std::min(1.0, std::abs(q[3])));
    physics::Quaternion applied{};
    if (!slerp({0, 0, 0, 1}, q, weight * std::min(1.0, .6 / std::max(angle, 1e-6)), applied))
        return false;
    parentQ[0] = -parentQ[0];
    parentQ[1] = -parentQ[1];
    parentQ[2] = -parentQ[2];
    auto result = product(parentQ, product(applied, worldQ));
    if (!normalize(result))
        return false;
    Transform next = local;
    write(next, result);
    for (double v : next.v)
        if (!std::isfinite(v))
            return false;
    local = next;
    return true;
}
} // namespace wild::motion
