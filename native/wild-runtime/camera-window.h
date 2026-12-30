#pragma once
#include <algorithm>
#include <cmath>

namespace wild::terrain {
// Targets stay inside a 5x5 visual window. Even at maximum zoom the eye
// remains on resident terrain (120 m half-width, 48 m pan + 65 m orbit).
struct CameraWindow {
    int x = 0, z = 0;
    static constexpr int side = 48;
    static constexpr int limit = 999998;
    bool operator==(CameraWindow other) const { return x == other.x && z == other.z; }
    bool operator!=(CameraWindow other) const { return !(*this == other); }
    float centerX() const { return float(x * side); }
    float centerZ() const { return float(z * side); }
    bool valid() const { return x >= -limit && x <= limit && z >= -limit && z <= limit; }
    bool withinPanRange(float px, float pz) const {
        return std::abs(px-centerX()) <= side && std::abs(pz-centerZ()) <= side;
    }
    static CameraWindow containing(float px, float pz) {
        auto cell = [](float p) {
            if (!std::isfinite(p)) return 0;
            return int(std::clamp(std::floor((double(p)+24.)/48.), -double(limit), double(limit)));
        };
        return {cell(px),cell(pz)};
    }
    CameraWindow next(float px, float pz) const {
        // Eight metres of hysteresis on either side of a tile boundary.
        auto target = containing(px,pz);
        if (std::abs(px-centerX()) <= 32) target.x = x;
        if (std::abs(pz-centerZ()) <= 32) target.z = z;
        return target;
    }
};
} // namespace wild::terrain
