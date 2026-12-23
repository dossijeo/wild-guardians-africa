#include "impact.h"
#include <algorithm>
#include <cmath>
namespace wild::physics {
ImpactResult impactResponse(const Hit &hit, const ImpactProfile &profile, double elapsed, double x, double z,
                            double heading, double radius, Response &out) noexcept {
    if (!std::isfinite(hit.at) || !std::isfinite(hit.ground) || !std::isfinite(hit.intensity) ||
        !std::isfinite(profile.mass) || profile.mass <= 0 || !std::isfinite(profile.reaction) ||
        !std::isfinite(elapsed) || !std::isfinite(x) || !std::isfinite(z) || !std::isfinite(heading) ||
        !std::isfinite(radius))
        return ImpactResult::Invalid;
    for (double v : hit.point)
        if (!std::isfinite(v))
            return ImpactResult::Invalid;
    for (double v : hit.direction)
        if (!std::isfinite(v))
            return ImpactResult::Invalid;
    const double age = elapsed - hit.at;
    if (!std::isfinite(age))
        return ImpactResult::Invalid;
    if (age < 0 || age > 1.1)
        return ImpactResult::Inactive;
    const double mass = std::sqrt(profile.mass),
                 pulse = std::sin(age * 14 / mass) * std::exp(-age * 6 / mass), c = std::cos(heading),
                 s = std::sin(heading);
    const double dx = hit.direction[0] * c - hit.direction[2] * s,
                 dz = hit.direction[0] * s + hit.direction[2] * c;
    const double lever = std::clamp((hit.point[0] - x) * c - (hit.point[2] - z) * s, -1.0, 1.0);
    const double height = std::clamp((hit.point[1] - hit.ground + .5) / std::max(.5, radius), .5, 1.4),
                 power = std::clamp(hit.intensity, 0.0, 2.0);
    const double longitudinal = ((hit.point[0] - x) * s + (hit.point[2] - z) * c) / std::max(.5, radius),
                 v = std::clamp(age / .16, 0.0, 1.0);
    const Response result{(-dz - std::min(0.0, hit.direction[1]) * .45 +
                           std::clamp(longitudinal, -1.0, 1.0) * hit.direction[1] * .2) *
                              profile.reaction * pulse * power * height,
                          (dx + lever * .25) * profile.reaction * pulse * power * height,
                          lever * .08 * pulse * power / profile.mass, v * v * (3 - 2 * v)};
    if (!std::isfinite(result.pitch) || !std::isfinite(result.roll) || !std::isfinite(result.yaw) ||
        !std::isfinite(result.blend))
        return ImpactResult::Invalid;
    out = result;
    return ImpactResult::Active;
}
} // namespace wild::physics
