#pragma once
#include "../../physics/terrain-hull.h"
#include "../../physics/fall.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <iostream>
#include <stdexcept>

namespace wild::animation {
inline void checkTerrainHull(const MotionAsset &asset, const physics::FittedLaunch &fit,
                             physics::TerrainView terrain) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    std::array<std::array<float, 49 * 49>, 9> heights{};
    std::array<physics::TerrainTile, 9> tiles{};
    for (int z = -1; z <= 1; ++z)
        for (int x = -1; x <= 1; ++x) {
            const auto i = std::size_t((z + 1) * 3 + x + 1);
            for (int iz = 0; iz < 49; ++iz)
                for (int ix = 0; ix < 49; ++ix) {
                    const int wx = x * 48 - 24 + ix, wz = z * 48 - 24 + iz;
                    heights[i][iz * 49 + ix] = float(.0125 * wx - .02 * wz + .0005 * wx * wz);
                }
            tiles[i] = {x, z, heights[i].data(), heights[i].size()};
        }
    const physics::TerrainView slope{tiles.data(), tiles.size()};
    physics::Bodies bodies{};
    const auto allocations = allocation_test::calls;
    require(physics::startFall(fit, bodies), "Terrain hull fixture failed");
    std::size_t total = 0, hulls = 0;
    const double angles[] = {0., .37, -.81};
    for (std::size_t i = 0; i < bodies.size(); ++i) {
        const auto &volume = fit.volumes[i];
        const auto &part = fit.launch.parts[i];
        physics::terrain_detail::TerrainHull unique{};
        require(physics::terrain_detail::distinctHull(volume, unique), "Distinct hull rejected");
        if (volume.samples) {
            ++hulls;
            std::size_t expected = 0;
            for (std::size_t j = 0; j < volume.hull.size(); ++j) {
                bool first = true;
                for (std::size_t k = 0; k < j; ++k)
                    if (volume.hull[k] == volume.hull[j]) {
                        first = false;
                        break;
                    }
                if (first)
                    ++expected;
            }
            require(unique.count == expected && unique.count <= volume.hull.size(), "Distinct count differs");
            for (std::size_t j = 0; j < unique.count; ++j) {
                require(unique.indices[j] < volume.hull.size(), "Distinct index out of range");
                for (std::size_t k = 0; k < j; ++k)
                    require(volume.hull[unique.indices[j]] != volume.hull[unique.indices[k]],
                            "Repeated distinct vertex");
            }
            total += unique.count;
        } else
            require(unique.count == 0, "Capsule has hull points");
        for (const auto &view : std::array<physics::TerrainView, 2>{terrain, slope})
            for (double angle : angles) {
                auto body = bodies[i];
                const auto yaw = physics::impact_rotation_detail::axis(1, angle * .5);
                body.pose.orientation = physics::impact_rotation_detail::product(yaw, body.pose.orientation);
                physics::GroundPlane a{}, b{};
                physics::Point pa{}, pb{};
                double ga = 0, gb = 0;
                require(physics::terrainSupport(view, body, part, volume, a, pa, ga),
                        "Reference terrain support failed");
                require(physics::terrainSupportDistinct(view, body, part, volume, unique, b, pb, gb),
                        "Distinct terrain support failed");
                require(pa == pb && ga == gb && a.normal == b.normal && a.height == b.height &&
                            a.skin == b.skin && a.friction == b.friction && a.restitution == b.restitution,
                        "Terrain hull result differs");
            }
        physics::GroundPlane plane{};
        plane.height = 123.;
        plane.normal = {1, 2, 3};
        physics::Point point{4, 5, 6};
        double gap = 77.;
        require(!physics::terrainSupportDistinct({}, bodies[i], part, volume, unique, plane, point, gap) &&
                    plane.height == 123. && plane.normal == physics::Point{1, 2, 3} &&
                    point == physics::Point{4, 5, 6} && gap == 77.,
                "Missing terrain changed outputs");
    }
    require(allocation_test::calls == allocations, "Terrain hull test allocated");
    std::cout << "TERRAIN_HULL " << asset.species << " bodies=" << bodies.size() << " hulls=" << hulls
              << " uniqueTotal=" << total << '\n';
}
} // namespace wild::animation
