#pragma once
#include "../../physics/terrain-hull.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <stdexcept>

namespace wild::animation {
inline void checkDistinctHull() {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto reference = [](const physics::CollisionVolume &volume, physics::terrain_detail::TerrainHull &out) {
        physics::terrain_detail::TerrainHull result{};
        if (!volume.samples) {
            out = result;
            return true;
        }
        if (volume.samples < 8)
            return false;
        // terrainSupport considers every hull entry, independently of samples.
        for (std::size_t i = 0; i < volume.hull.size(); ++i) {
            for (double v : volume.hull[i])
                if (!std::isfinite(v))
                    return false;
            bool seen = false;
            for (std::size_t j = 0; j < i; ++j)
                if (volume.hull[j] == volume.hull[i]) {
                    seen = true;
                    break;
                }
            if (!seen)
                result.indices[result.count++] = static_cast<std::uint8_t>(i);
        }
        out = result;
        return true;
    };
    physics::CollisionVolume volume{};
    physics::terrain_detail::TerrainHull actual{}, expected{};
    const auto calls = allocation_test::calls;
    auto compare = [&](const char *why) {
        const bool a = physics::terrain_detail::distinctHull(volume, actual);
        const bool b = reference(volume, expected);
        check(a == b, why);
        if (!a)
            return;
        check(actual.count == expected.count, why);
        for (std::size_t i = 0; i < actual.count; ++i)
            check(actual.indices[i] == expected.indices[i], why);
    };
    for (std::size_t i = 0; i < volume.hull.size(); ++i)
        volume.hull[i] = {double(i), double(i % 11), -double(i)};
    volume.samples = 0;
    compare("zero samples");
    check(actual.count == 0, "zero samples produced hull");
    for (std::size_t n = 1; n <= 7; ++n) {
        volume.samples = n;
        compare("short sample count");
    }
    volume.samples = 8;
    compare("all 96 unique");
    check(actual.count == 96, "did not include all reference hull entries");
    for (std::size_t i = 0; i < volume.hull.size(); ++i)
        volume.hull[i] = {double(i % 7), double((i % 7) * 2), 1.};
    volume.samples = 96;
    compare("repeated stable order");
    check(actual.count == 7, "repeat count");
    volume.hull.fill({0., 0., 0.});
    volume.hull[1] = {-0., 0., -0.};
    volume.hull[2] = {std::nextafter(0., 1.), 0., 0.};
    volume.hull[3] = {std::nextafter(1., 2.), 0., 0.};
    volume.hull[4] = {1., 0., 0.};
    volume.hull[5] = {std::nextafter(1., 0.), 0., 0.};
    compare("signed zero and one ULP neighbors");
    check(actual.count == 5 && actual.indices[0] == 0 && actual.indices[1] == 2 && actual.indices[2] == 3 &&
              actual.indices[3] == 4 && actual.indices[4] == 5,
          "ULP or stable ordering");
    volume.hull[95][2] = std::numeric_limits<double>::quiet_NaN();
    compare("NaN hull point");
    volume.hull[95][2] = std::numeric_limits<double>::infinity();
    compare("infinite hull point");
    check(allocation_test::calls == calls, "distinct hull allocated");
}
} // namespace wild::animation
