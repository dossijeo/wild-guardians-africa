#pragma once
#include "../../motion/impact-launch.h"
#include "../../physics/fall.h"
#include "../../physics/terrain-hull.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <stdexcept>

namespace wild::animation {
inline void benchmarkTerrain(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                             const motion::PoseView &pose, const physics::Hit &hit,
                             physics::TerrainView terrain) {
    const char *enabled = std::getenv("WG_TERRAIN_BENCH");
    if (!enabled || std::strcmp(enabled, "1") != 0)
        return;
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    motion::ImpactLaunch launch(asset, colliders);
    check(launch.prepare(pose, hit, 0.) && launch.ready(), "terrain benchmark launch");
    physics::Bodies baseline{}, prepared{};
    check(physics::startFall(launch.fitted(), baseline), "terrain benchmark bodies");
    prepared = baseline;
    const physics::Point gravity{0., -9.81, 0.};
    auto regularStep = [&] { return physics::terrainStep(baseline, launch.fitted(), terrain, gravity); };
    auto preparedStep = [&] { return launch.terrainStep(prepared, terrain, gravity); };
    const auto calls = allocation_test::calls;
    const auto bytes = allocation_test::bytes;
    // Ten warmup steps per variant, alternating first caller.
    for (unsigned i = 0; i < 10; ++i)
        if (i % 2 == 0)
            check(regularStep() && preparedStep(), "terrain warmup failed");
        else
            check(preparedStep() && regularStep(), "terrain warmup failed");
    std::array<double, 19> regularUs{}, preparedUs{};
    using Clock = std::chrono::steady_clock;
    for (std::size_t batch = 0; batch < regularUs.size(); ++batch) {
        double regular = 0., optimized = 0.;
        auto one = [&](bool old) {
            const auto start = Clock::now();
            const bool ok = old ? regularStep() : preparedStep();
            const auto end = Clock::now();
            check(ok, "terrain benchmark step failed");
            (old ? regular : optimized) += std::chrono::duration<double, std::micro>(end - start).count();
        };
        for (unsigned i = 0; i < 10; ++i) {
            if ((batch + i) % 2 == 0) {
                one(true);
                one(false);
            } else {
                one(false);
                one(true);
            }
        }
        regularUs[batch] = regular / 10.;
        preparedUs[batch] = optimized / 10.;
    }
    const auto newCalls = allocation_test::calls - calls, newBytes = allocation_test::bytes - bytes;
    double regularChecksum = 0., preparedChecksum = 0.;
    for (std::size_t i = 0; i < baseline.size(); ++i)
        for (int k = 0; k < 3; ++k) {
            regularChecksum += baseline[i].pose.center[k] * double(i + 1);
            preparedChecksum += prepared[i].pose.center[k] * double(i + 1);
        }
    check(std::isfinite(regularChecksum) && std::isfinite(preparedChecksum), "terrain checksum nonfinite");
    check(regularChecksum == preparedChecksum && !newCalls, "terrain benchmark mismatch or allocation");
    std::sort(regularUs.begin(), regularUs.end());
    std::sort(preparedUs.begin(), preparedUs.end());
    std::cout << "TERRAIN_BENCH species=" << asset.species << " warmup=10 measured=190"
              << " regular_median_us=" << regularUs[9] << " prepared_median_us=" << preparedUs[9]
              << " new_calls=" << newCalls << " new_bytes=" << newBytes
              << " regular_checksum=" << regularChecksum << " prepared_checksum=" << preparedChecksum << '\n';
}
} // namespace wild::animation
