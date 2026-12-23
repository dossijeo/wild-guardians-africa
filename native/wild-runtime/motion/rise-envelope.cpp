#include "rise-point.h"
#include "rise-contacts.h"
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::motion {
bool riseEnvelope(const animation::SupportAsset &recovery, const animation::SupportAsset *skin,
                  const JointMatrix *palette, std::size_t count, const std::array<double, 3> &origin,
                  physics::ContactBox &out) noexcept {
    if (!palette || !count || recovery.jointCount != count ||
        (skin && (skin->jointCount != count || skin->species != recovery.species)))
        return false;
    if (recovery.ground.empty() || (skin && skin->ground.empty()) ||
        !rise_detail::validPalette(palette, count, origin))
        return false;
    physics::ContactBox result{};
    for (int k = 0; k < 3; k++) {
        result.min[k] = std::numeric_limits<double>::infinity();
        result.max[k] = -std::numeric_limits<double>::infinity();
    }
    std::size_t seen = 0;
    auto expand = [&](const animation::SupportAsset &asset) -> bool {
        for (const auto &p : asset.ground) {
            rise_detail::Point xyz;
            if (!rise_detail::deform(p, palette, count, origin, xyz))
                return false;
            for (int k = 0; k < 3; k++) {
                result.min[k] = std::min(result.min[k], xyz[k]);
                result.max[k] = std::max(result.max[k], xyz[k]);
            }
            seen++;
        }
        return true;
    };
    if (!expand(recovery) || (skin && !expand(*skin)) || !seen)
        return false;
    out = result;
    return true;
}
} // namespace wild::motion
