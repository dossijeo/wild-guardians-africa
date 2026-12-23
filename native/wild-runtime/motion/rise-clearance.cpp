#include "rise-cloth.h"
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::motion {
static bool lowestPoint(const animation::SupportAsset &asset, const std::vector<std::size_t> *indices,
                        const JointMatrix *palette, std::size_t count, const ClothPoint &origin,
                        animation::Surface surface, void *context, ClothPoint &lowest,
                        double &clearance) noexcept {
    if (asset.ground.empty() || !palette || !surface || !count || count != asset.jointCount)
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
    double best = std::numeric_limits<double>::infinity();
    ClothPoint bestPoint{};
    try {
        const auto size = indices ? indices->size() : asset.ground.size();
        for (std::size_t i = 0; i < size; ++i) {
            const auto index = indices ? (*indices)[i] : i;
            if (index >= asset.ground.size())
                return false;
            const auto &p = asset.ground[index];
            for (float v : p.position)
                if (!std::isfinite(v))
                    return false;
            ClothPoint point{};
            double total = 0;
            for (int k = 0; k < 4; k++) {
                const double w = p.weights[k];
                const auto id = p.joints[k];
                if (!std::isfinite(w) || w < 0 || id >= count)
                    return false;
                total += w;
                if (w == 0)
                    continue;
                const auto &m = palette[id].v;
                const double x = p.position[0], y = p.position[1], z = p.position[2];
                for (int j = 0; j < 3; j++)
                    point[j] += w * (m[j] * x + m[4 + j] * y + m[8 + j] * z + m[12 + j] + origin[j]);
            }
            if (std::abs(total - 1) > .01)
                return false;
            for (double v : point)
                if (!std::isfinite(v))
                    return false;
            const double height = surface(context, point[0], point[2]), gap = point[1] - height;
            if (!std::isfinite(height) || !std::isfinite(gap))
                return false;
            if (gap < best) {
                best = gap;
                bestPoint = point;
            }
        }
    } catch (...) {
        return false;
    }
    if (!std::isfinite(best))
        return false;
    lowest = bestPoint;
    clearance = best;
    return true;
}
bool lowestCloth(const animation::SupportAsset &asset, const std::vector<std::size_t> &indices,
                 const JointMatrix *palette, std::size_t count, const ClothPoint &origin,
                 animation::Surface surface, void *context, ClothPoint &lowest, double &clearance) noexcept {
    return lowestPoint(asset, &indices, palette, count, origin, surface, context, lowest, clearance);
}
bool riseClearance(const animation::SupportAsset &asset, const JointMatrix *palette, std::size_t count,
                   const std::array<double, 3> &origin, animation::Surface surface, void *context,
                   double &clearance) noexcept {
    ClothPoint lowest{};
    return lowestPoint(asset, nullptr, palette, count, origin, surface, context, lowest, clearance);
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
