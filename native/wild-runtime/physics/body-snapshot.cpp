#include "body-snapshot.h"
#include "../motion/local-rotation.h"
#include <cmath>

namespace wild::physics {
bool snapshotBodies(const Links &links, const motion::Matrix *world, std::size_t count, const Point &origin,
                    const BodyFrame &captured, BodySnapshot &out) noexcept {
    if (!world)
        return false;
    for (double v : origin)
        if (!std::isfinite(v))
            return false;
    BodySnapshot result{};
    for (std::size_t i = 0; i < links.size(); i++) {
        if (links[i].bone >= count || links[i].tip >= count || !std::isfinite(captured[i].length) ||
            captured[i].length <= 0)
            return false;
        const auto &m = world[links[i].bone];
        Quaternion bone{}, inverse = captured[i].offset;
        if (!motion::localRotation(m, bone) || bodyNorm(inverse) < 1e-6 ||
            !impact_rotation_detail::normalize(inverse))
            return false;
        inverse[0] = -inverse[0];
        inverse[1] = -inverse[1];
        inverse[2] = -inverse[2];
        auto body = impact_rotation_detail::product(bone, inverse);
        if (!impact_rotation_detail::normalize(body))
            return false;
        const double half = captured[i].length * .5;
        // Rotate (0, half, 0) by body quaternion.
        const double tx = -2 * body[2] * half, ty = 0, tz = 2 * body[0] * half;
        auto &dst = result[i];
        dst.orientation = body;
        dst.center = {m.v[12] + origin[0] + body[3] * tx + body[1] * tz - body[2] * ty,
                      m.v[13] + origin[1] + half + body[3] * ty + body[2] * tx - body[0] * tz,
                      m.v[14] + origin[2] + body[3] * tz + body[0] * ty - body[1] * tx};
        for (double v : dst.center)
            if (!std::isfinite(v))
                return false;
    }
    out = result;
    return true;
}
} // namespace wild::physics
