#pragma once
#include <iterator>
#include "crop-pose.h"
#include "campaign/crop-growth.h"

namespace wild::lab {
inline constexpr float seconds[]{90, 120, 80, 150, 85, 70, 130, 100};
inline constexpr int speeds[]{1, 2, 5, 10, 25};

// A demonstration can run faster than a campaign. Remap the interval
// around each authored bridge so its visible duration stays configurable.
inline double bridgeGrowth(double fraction, double duration, double gameDuration, double morph) {
    using namespace wild::render;
    const double g = std::clamp(fraction, 0., 1.);
    if (g < cropMarks[0] || g >= 1.) return g * gameDuration;
    int i = 0;
    while (i < 3 && g >= cropMarks[i + 1]) ++i;
    const double span = cropMarks[i + 1] - cropMarks[i], local = (g - cropMarks[i]) / span;
    const double width = morph > 0 ? std::min(.34, morph / (span * duration)) : .34;
    const double native = std::min(.34, 2. / (span * gameDuration));
    const double a = .81 - width / 2, b = .81 + width / 2;
    const double A = .81 - native / 2, B = .81 + native / 2;
    const double mapped = local < a ? local * A / a : local > b ? B + (local - b) * (1 - B) / (1 - b)
                                                                   : A + (local - a) * (B - A) / (b - a);
    return (cropMarks[i] + mapped * span) * gameDuration;
}
inline render::CropPose pose(unsigned crop, double fraction) {
    if (crop >= std::size(render::cropIds)) return {};
    const double game = campaign::growthSeconds(render::cropIds[crop]);
    return render::cropPose(crop, bridgeGrowth(fraction, seconds[crop], game, 2.), game);
}
} // namespace wild::lab
