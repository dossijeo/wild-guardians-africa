#pragma once
#include "../motion-asset.h"
#include "../../motion/impact-launch.h"
#include "../../physics/fall.h"
#include "../../physics/terrain-contact.h"
#include "count-new.h"
#include <algorithm>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>

namespace wild::animation {
inline void checkBoxModel(const MotionAsset &asset, const motion::ImpactLaunch &prepared,
                          physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    require(prepared.ready() && terrain.solids.count == 0, "Invalid box model fixture");
    physics::Bodies initial{};
    require(physics::startFall(prepared.fitted(), initial), "Box model start failed");
    const auto &fit = prepared.fitted();
    auto extreme = [&](const physics::Bodies &b, std::size_t i, const physics::Point &dir) {
        auto part = fit.launch.parts[i];
        part.body = b[i].pose;
        physics::Point point{};
        require(physics::supportPoint(part, fit.volumes[i], dir, point), "Box model support failed");
        for (double v : point)
            require(std::isfinite(v), "Invalid support coordinate");
        return point;
    };
    double maxX = -std::numeric_limits<double>::infinity(), minY = std::numeric_limits<double>::infinity(),
           maxY = -std::numeric_limits<double>::infinity(), minZ = std::numeric_limits<double>::infinity(),
           maxZ = -std::numeric_limits<double>::infinity();
    for (std::size_t i = 0; i < initial.size(); ++i) {
        maxX = std::max(maxX, extreme(initial, i, {1, 0, 0})[0]);
        minY = std::min(minY, extreme(initial, i, {0, -1, 0})[1]);
        maxY = std::max(maxY, extreme(initial, i, {0, 1, 0})[1]);
        minZ = std::min(minZ, extreme(initial, i, {0, 0, -1})[2]);
        maxZ = std::max(maxZ, extreme(initial, i, {0, 0, 1})[2]);
    }
    physics::ContactBox wall{{maxX + .02, minY - 3, minZ - 3}, {maxX + 1, maxY + 3, maxZ + 3}, true};
    physics::ContactBox disabled = wall;
    disabled.active = false;
    auto live = terrain, off = terrain;
    live.solids = {&wall, 1};
    off.solids = {&disabled, 1};
    auto free = initial, blocked = initial, repeated = initial, inactive = initial;
    auto same = [](const physics::Bodies &a, const physics::Bodies &b) {
        for (std::size_t i = 0; i < a.size(); ++i)
            if (a[i].pose.center != b[i].pose.center || a[i].pose.orientation != b[i].pose.orientation ||
                a[i].linear != b[i].linear || a[i].angular != b[i].angular ||
                a[i].localCenter != b[i].localCenter || a[i].inverseInertia != b[i].inverseInertia ||
                a[i].inverseMass != b[i].inverseMass || a[i].angularDamping != b[i].angularDamping)
                return false;
        return true;
    };
    double maxDisplacement = 0, maxPenetration = 0;
    const auto mark = allocation_test::calls;
    for (int tick = 0; tick < 10; ++tick) {
        require(prepared.terrainStep(free, terrain, {0, -9.81, 0}) &&
                    prepared.terrainStep(blocked, live, {0, -9.81, 0}) &&
                    prepared.terrainStep(repeated, live, {0, -9.81, 0}) &&
                    prepared.terrainStep(inactive, off, {0, -9.81, 0}),
                "Box model step failed");
        require(same(blocked, repeated), "Box model not repeatable");
        require(same(free, inactive), "Inactive box changed trajectory");
        for (std::size_t i = 0; i < initial.size(); ++i) {
            double squared = 0;
            for (int k = 0; k < 3; ++k) {
                const double delta = blocked[i].pose.center[k] - free[i].pose.center[k];
                squared += delta * delta;
            }
            require(std::isfinite(squared), "Invalid box displacement");
            maxDisplacement = std::max(maxDisplacement, std::sqrt(squared));
            maxPenetration = std::max(maxPenetration, extreme(blocked, i, {1, 0, 0})[0] - wall.min[0]);
        }
        require(allocation_test::calls == mark, "Box model step allocated");
    }
    require(maxDisplacement > 0, "Box did not affect real body trajectory");
    std::cout << "BOX_MODEL species=" << asset.species << " ticks=10 max_displacement=" << maxDisplacement
              << " max_penetration=" << maxPenetration << '\n';
}
} // namespace wild::animation
