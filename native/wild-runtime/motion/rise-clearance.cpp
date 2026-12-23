#include "rise-point.h"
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
    if (!rise_detail::validPalette(palette, count, origin))
        return false;
    double best = std::numeric_limits<double>::infinity();
    ClothPoint bestPoint{};
    try {
        const auto size = indices ? indices->size() : asset.ground.size();
        for (std::size_t i = 0; i < size; ++i) {
            const auto index = indices ? (*indices)[i] : i;
            if (index >= asset.ground.size())
                return false;
            const auto &p = asset.ground[index];
            ClothPoint point;
            if (!rise_detail::deform(p, palette, count, origin, point))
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
