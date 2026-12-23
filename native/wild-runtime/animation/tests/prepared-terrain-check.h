#pragma once
#include "../../motion/impact-launch.h"
#include "../../motion/animal-sampler.h"
#include "../../physics/fall.h"
#include "../../physics/terrain-contact.h"
#include "count-new.h"
#include <cmath>
#include <iostream>
#include <limits>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkPreparedTerrain(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                                 const SupportAsset &support, const motion::PoseView &pose,
                                 const physics::Hit &hit, physics::TerrainView terrain) {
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
    auto launch = std::make_unique<motion::ImpactLaunch>(asset, colliders);
    motion::AnimalSampler sampler(asset, support);
    const auto allocations = allocation_test::calls;
    const physics::Point gravity{0, -9.81, 0};
    auto run = [&](const motion::PoseView &input) {
        require(launch->prepare(input, hit, 0.) && launch->ready(), "Prepared launch failed");
        physics::Bodies ordinary{}, prepared{};
        require(physics::startFall(launch->fitted(), ordinary), "Prepared terrain initial bodies failed");
        prepared = ordinary;
        for (int tick = 0; tick < 30; ++tick) {
            require(physics::terrainStep(ordinary, launch->fitted(), terrain, gravity),
                    "Ordinary terrain step failed");
            require(launch->terrainStep(prepared, terrain, gravity), "Prepared terrain step failed");
            require(same(ordinary, prepared), "Prepared terrain bodies differ");
        }
    };
    run(pose);
    physics::terrain_detail::TerrainHulls first{}, second{};
    require(physics::terrain_detail::prepareTerrainHulls(launch->fitted(), first), "First support hulls");
    auto flat = [](void *, double, double) { return 0.; };
    require(sampler.sampleAction(71, "Walking", actionDuration(asset.species, "Walking") * .76, 3.25, 2.25,
                                 0., flat, nullptr),
            "Second pose");
    const auto moved = sampler.launchPose();
    run(moved);
    require(physics::terrain_detail::prepareTerrainHulls(launch->fitted(), second), "Second support hulls");
    bool changed = false;
    for (std::size_t i = 0; i < first.size(); ++i)
        changed |= first[i].count != second[i].count || first[i].indices != second[i].indices;
    require(changed, "Second pose did not exercise new supports");
    physics::Bodies preserved{};
    require(physics::startFall(launch->fitted(), preserved), "Second launch bodies failed");
    const auto before = preserved;
    auto invalid = hit;
    invalid.direction[0] = std::numeric_limits<double>::quiet_NaN();
    require(!launch->prepare(moved, invalid, 0.) && !launch->ready(), "Invalid prepare accepted");
    require(!launch->terrainStep(preserved, terrain, gravity) && same(before, preserved),
            "Rejected prepare retained terrain data or changed bodies");
    require(allocation_test::calls == allocations, "Prepared terrain allocated");
    std::cout << "PREPARED_TERRAIN " << asset.species << " poses=2 ticks=30 exact=1\n";
}
} // namespace wild::animation
