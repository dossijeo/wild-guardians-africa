#include "rise-ground.h"
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::motion {
bool riseClearance(const animation::SupportAsset &asset, const JointMatrix *palette, std::size_t count,
                   const std::array<double, 3> &origin, animation::Surface surface, void *context,
                   double &clearance) noexcept {
    if (!palette || !surface || !count || count != asset.jointCount || asset.ground.empty())
        return false;
    for (double v : origin)
        if (!std::isfinite(v))
            return false;
    for (std::size_t i = 0; i < count; i++) {
        const auto &m = palette[i].v;
        for (float v : m)
            if (!std::isfinite(v))
                return false;
        if (std::abs(m[3]) > 1e-6 || std::abs(m[7]) > 1e-6 || std::abs(m[11]) > 1e-6 ||
            std::abs(m[15] - 1) > 1e-6)
            return false;
    }
    double minimum = std::numeric_limits<double>::infinity();
    try {
        for (const auto &p : asset.ground) {
            for (float v : p.position)
                if (!std::isfinite(v))
                    return false;
            double x = 0, y = 0, z = 0, total = 0;
            for (int k = 0; k < 4; k++) {
                const double w = p.weights[k];
                const auto id = p.joints[k];
                if (!std::isfinite(w) || w < 0 || id >= count)
                    return false;
                total += w;
                if (w == 0)
                    continue;
                const auto &m = palette[id].v;
                const double a = p.position[0], b = p.position[1], c = p.position[2];
                x += w * (m[0] * a + m[4] * b + m[8] * c + m[12] + origin[0]);
                y += w * (m[1] * a + m[5] * b + m[9] * c + m[13] + origin[1]);
                z += w * (m[2] * a + m[6] * b + m[10] * c + m[14] + origin[2]);
            }
            if (std::abs(total - 1) > .01 || !std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z))
                return false;
            const double ground = surface(context, x, z), d = y - ground;
            if (!std::isfinite(ground) || !std::isfinite(d))
                return false;
            minimum = std::min(minimum, d);
        }
    } catch (...) {
        return false;
    }
    if (!std::isfinite(minimum))
        return false;
    clearance = minimum;
    return true;
}
double riseTarget(double entryClearance, double age) noexcept {
    if (!std::isfinite(age))
        return std::numeric_limits<double>::quiet_NaN();
    if (!std::isfinite(entryClearance))
        return .01;
    const double duration = entryClearance < 0 ? .15 : .65;
    const double t = std::max(0.0, std::min(1.0, age / duration));
    const double blend = t * t * (3 - 2 * t);
    return entryClearance * (1 - blend) + .01 * blend;
}
} // namespace wild::motion
