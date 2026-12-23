#include "ragdoll.h"
#include "../motion/local-rotation.h"
#include <cmath>

namespace wild::physics {
bool captureFrame(const Links &links, const motion::Matrix *world, std::size_t count, const Point &origin,
                  BodyFrame &out) noexcept {
    if (!world)
        return false;
    for (double v : origin)
        if (!std::isfinite(v))
            return false;
    BodyFrame result{};
    for (std::size_t i = 0; i < links.size(); i++) {
        const auto &link = links[i];
        if (link.bone >= count || link.tip >= count)
            return false;
        const auto &bone = world[link.bone].v;
        const auto &tip = world[link.tip].v;
        for (double v : bone)
            if (!std::isfinite(v))
                return false;
        for (double v : tip)
            if (!std::isfinite(v))
                return false;
        auto &seg = result[i];
        if (link.virtualTip)
            for (double v : link.localTip)
                if (!std::isfinite(v))
                    return false;
        for (int k = 0; k < 3; k++) {
            seg.start[k] = bone[12 + k] + origin[k];
            if (link.virtualTip) {
                seg.end[k] = tip[12 + k] + tip[k] * link.localTip[0] + tip[4 + k] * link.localTip[1] +
                             tip[8 + k] * link.localTip[2] + origin[k];
            } else
                seg.end[k] = tip[12 + k] + origin[k];
            if (!std::isfinite(seg.start[k]) || !std::isfinite(seg.end[k]))
                return false;
        }
        double x = seg.end[0] - seg.start[0], y = seg.end[1] - seg.start[1], z = seg.end[2] - seg.start[2];
        seg.length = std::hypot(x, y, z);
        if (!std::isfinite(seg.length) || seg.length < 1e-12)
            return false;
        x /= seg.length;
        y /= seg.length;
        z /= seg.length;
        Quaternion inverse{-z, 0, x, 1 + y};
        if (inverse[3] < 1e-8)
            inverse = {0, 0, -1, 0};
        const double n = std::hypot(std::hypot(inverse[0], inverse[1]), std::hypot(inverse[2], inverse[3]));
        if (!(n > 0) || !std::isfinite(n))
            return false;
        for (double &v : inverse)
            v /= n;
        Quaternion boneQ{};
        if (!motion::localRotation(world[link.bone], boneQ))
            return false;
        seg.offset = impact_rotation_detail::product(inverse, boneQ);
        if (!impact_rotation_detail::normalize(seg.offset))
            return false;
    }
    out = result;
    return true;
}
} // namespace wild::physics
