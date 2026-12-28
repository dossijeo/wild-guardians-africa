#pragma once
#include "../../../src/world/wild-engine/spatial-site.h"
#include <algorithm>
#include <cmath>

namespace wild::campaign {
// Only a wet footprint permits a correction. Search outward in the same
// order for both the preview and the purchase. Bounds span the whole site.
inline double drySearchRadius(spatial::Point low, spatial::Point high) {
    return .2*std::max(high[0]-low[0],high[1]-low[1]);
}
template<class Accept>
bool nearbyDrySite(spatial::Point origin, spatial::Point low, spatial::Point high, Accept accept) {
    const double limit=drySearchRadius(low,high);
    for (int ring=1;ring<=8;++ring) for (int angle=0;angle<32;++angle) {
        const double r=limit*ring/8, a=angle*3.14159265358979323846/16;
        if (accept(spatial::Point{origin[0]+r*std::cos(a),origin[1]+r*std::sin(a)})) return true;
    }
    return false;
}
} // namespace wild::campaign
