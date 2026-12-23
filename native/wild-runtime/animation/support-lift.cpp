#include "support.h"
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::animation {
bool measureLift(const SupportAsset &asset, const motion::JointMatrix *palette, std::size_t count,
                 const std::array<double, 3> &origin, Surface surface, void *context, Lift &out,
                 LiftPass pass) noexcept {
    if (!palette || (!surface && pass != LiftPass::Ground) || !count || count != asset.jointCount)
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
    auto sample = [&](const SupportPoint &p, double &x, double &y, double &z, double lift) noexcept {
        for (float v : p.position)
            if (!std::isfinite(v))
                return false;
        x = y = z = 0;
        double sum = 0;
        for (int k = 0; k < 4; k++) {
            const double w = p.weights[k];
            const auto j = p.joints[k];
            if (!std::isfinite(w) || w < 0 || j >= count)
                return false;
            sum += w;
            if (w == 0)
                continue;
            const auto &m = palette[j].v;
            x += w * (m[0] * double(p.position[0]) + m[4] * double(p.position[1]) +
                      m[8] * double(p.position[2]) + m[12] + origin[0]);
            y += w * (m[1] * double(p.position[0]) + m[5] * double(p.position[1]) +
                      m[9] * double(p.position[2]) + m[13] + origin[1] + lift);
            z += w * (m[2] * double(p.position[0]) + m[6] * double(p.position[1]) +
                      m[10] * double(p.position[2]) + m[14] + origin[2]);
        }
        return std::abs(sum - 1) <= .01 && std::isfinite(x) && std::isfinite(y) && std::isfinite(z);
    };
    double minimum = std::numeric_limits<double>::infinity(), x, y, z;
    if (pass != LiftPass::Feet)
        for (const auto &p : asset.ground) {
            if (!sample(p, x, y, z, 0))
                return false;
            minimum = std::min(minimum, y - origin[1]);
        }
    const double ground = pass == LiftPass::Feet || asset.ground.empty() ? 0 : std::max(0.0, .022 - minimum);
    double terrain = 0;
    try {
        if (pass != LiftPass::Ground)
            for (const auto &p : asset.feet) {
                if (!sample(p, x, y, z, ground))
                    return false;
                const double height = surface(context, x, z);
                if (!std::isfinite(height))
                    return false;
                const double lift = .01 + height - y;
                if (!std::isfinite(lift))
                    return false;
                terrain = std::max(terrain, lift);
            }
    } catch (...) {
        return false;
    }
    if (!std::isfinite(ground) || !std::isfinite(terrain))
        return false;
    out = {ground, terrain};
    return true;
}
} // namespace wild::animation
