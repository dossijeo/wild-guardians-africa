#include "fitted-launch.h"
#include <cmath>
namespace wild::physics {
bool prepareFittedLaunch(const BodyFrame &frame, const Links &links, const LinkSpecs &specs,
                         const LaunchInput &input, const CollisionVolumes &volumes,
                         FittedLaunch &out) noexcept {
    FittedLaunch value{};
    if (!prepareLaunch(frame, links, specs, input, value.launch))
        return false;
    for (std::size_t i = 0; i < volumes.size(); i++) {
        const auto &v = volumes[i];
        if (v.samples == 0)
            continue;
        if (v.samples < 8 || !std::isfinite(v.radius) || v.radius <= 0 || !std::isfinite(v.halfHeight) ||
            v.halfHeight < 0)
            return false;
        for (double x : v.offset)
            if (!std::isfinite(x))
                return false;
        for (const auto &point : v.hull)
            for (double x : point)
                if (!std::isfinite(x))
                    return false;
        value.volumes[i] = v;
        value.launch.parts[i].radius = v.radius;
        value.launch.parts[i].halfHeight = v.halfHeight;
    }
    out = value;
    return true;
}
} // namespace wild::physics
