#pragma once
#include "../../motion/impact-launch.h"
#include "../../physics/box-support.h"
#include "../../physics/fall.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>

namespace wild::animation {
inline void benchmarkBox(const MotionAsset &asset, const motion::ImpactLaunch &prepared,
                         physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    auto same = [](const physics::Bodies &a, const physics::Bodies &b) {
        for (std::size_t i = 0; i < a.size(); ++i) {
            const auto &x = a[i], &y = b[i];
            if (x.pose.center != y.pose.center || x.pose.orientation != y.pose.orientation ||
                x.localCenter != y.localCenter || x.linear != y.linear || x.angular != y.angular ||
                x.inverseInertia != y.inverseInertia || x.inverseMass != y.inverseMass ||
                x.angularDamping != y.angularDamping)
                return false;
        }
        return true;
    };
    require(prepared.ready(), "Box benchmark launch not ready");
    physics::Bodies initial{};
    require(physics::startFall(prepared.fitted(), initial), "Box benchmark initial bodies");
    double right = -std::numeric_limits<double>::infinity(), centerZ = 0;
    for (const auto &b : initial)
        right = std::max(right, b.pose.center[0]);
    centerZ = initial[0].pose.center[2];
    require(std::isfinite(right) && std::isfinite(centerZ), "Invalid box benchmark pose");
    std::array<physics::ContactBox, 16> boxes{};
    for (std::size_t i = 0; i < boxes.size(); ++i) {
        const double x = right + 15. + double(i % 4) * 1.5, z = centerZ + (double(i / 4) - 1.5) * 1.5;
        boxes[i].min = {x, -2., z};
        boxes[i].max = {x + .5, 4., z + .5};
        boxes[i].active = true;
    }
    auto empty = terrain, crowded = terrain;
    empty.solids = {};
    crowded.solids = {boxes.data(), boxes.size()};
    using Clock = std::chrono::steady_clock;
    std::array<double, 60> baseline{}, withBoxes{};
    const physics::Point gravity{0, -9.81, 0};
    const auto allocations = allocation_test::calls;
    for (int round = 0; round < 3; ++round) {
        auto a = initial, b = initial;
        for (int tick = 0; tick < 20; ++tick) {
            const auto index = std::size_t(round * 20 + tick);
            auto measure = [&](physics::Bodies &bodies, physics::TerrainView view, double &micros) {
                const auto begin = Clock::now();
                const bool ok = prepared.terrainStep(bodies, view, gravity);
                const auto end = Clock::now();
                micros = std::chrono::duration<double, std::micro>(end - begin).count();
                return ok && std::isfinite(micros) && micros >= 0;
            };
            // Reverse execution order every round to avoid a fixed ordering bias.
            if (round % 2 == 0) {
                require(measure(a, empty, baseline[index]), "Empty terrain step failed");
                require(measure(b, crowded, withBoxes[index]), "Box terrain step failed");
            } else {
                require(measure(b, crowded, withBoxes[index]), "Box terrain step failed");
                require(measure(a, empty, baseline[index]), "Empty terrain step failed");
            }
            require(same(a, b), "Far boxes changed bodies");
            for (std::size_t i = 0; i < b.size(); ++i)
                for (const auto &box : boxes) {
                    physics::GroundPlane face{};
                    physics::Point point{};
                    bool touching = false;
                    require(physics::boxSupport(b[i], prepared.fitted().launch.parts[i],
                                                prepared.fitted().volumes[i], box, face, point, touching) &&
                                !touching,
                            "Benchmark box was not distant");
                }
        }
    }
    require(allocation_test::calls == allocations, "Box benchmark allocated");
    std::sort(baseline.begin(), baseline.end());
    std::sort(withBoxes.begin(), withBoxes.end());
    std::cout << "BOX_BENCH " << asset.species << " samples=60 median_empty_us=" << baseline[29]
              << " median_16_boxes_us=" << withBoxes[29] << '\n';
}
} // namespace wild::animation
