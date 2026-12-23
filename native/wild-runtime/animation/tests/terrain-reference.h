#pragma once
#include "../../physics/terrain-contact.h"
#include "../../world-frame.h"
#include <json.hpp>
#include <algorithm>
#include <chrono>
#include <array>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <vector>

namespace wild::physics {
inline void checkTerrainDrop(const FittedLaunch &fitted, const std::array<BodyMass, 14> &mass,
                             const std::size_t &newCalls) {
    // Build fixtures once, before the allocation counter starts, and retain height storage.
    static const std::array<WorldFrame, 6> frames = [] {
        std::array<WorldFrame, 6> result;
        const char *names[] = {"sabana", "gran-rio", "manglares", "volcanes", "gran-canon", "desierto"};
        for (int i = 0; i < 6; ++i) {
            nlohmann::json state = {
                {"biome", names[i]},
                {"seed", "712"},
                {"initialPreparation", true},
                {"villages",
                 nlohmann::json::array(
                     {{{"id", "village-1"}, {"x", 0}, {"z", 0}, {"buildings", nlohmann::json::array()}}})},
                {"structures", nlohmann::json::array()},
                {"suppressed", nlohmann::json::array()}};
            Campaign game;
            game.biome = i;
            game.seed = "712";
            game.snapshot = state.dump();
            result[i] = generateWorld(game);
        }
        return result;
    }();
    for (int biome = 0; biome < 6; ++biome) {
        const auto &frame = frames[biome];
        std::vector<TerrainTile> tiles;
        tiles.reserve(frame.chunks.size());
        for (const auto &chunk : frame.chunks)
            tiles.push_back({chunk.cx, chunk.cz, chunk.heights.data(), chunk.heights.size()});
        TerrainView view{tiles.data(), tiles.size()};
        const auto mark = newCalls;
        Bodies bodies{};
        for (std::size_t i = 0; i < bodies.size(); ++i)
            if (!startBody(fitted.launch.parts[i], mass[i], fitted.launch.velocity,
                           i == 0 ? fitted.launch.torque : Point{}, bodies[i]))
                throw std::runtime_error("Terrain start failed");
        double minimum = std::numeric_limits<double>::infinity();
        for (std::size_t i = 0; i < bodies.size(); ++i) {
            GroundPlane p{};
            Point s{};
            double gap = 0;
            if (!terrainSupport(view, bodies[i], fitted.launch.parts[i], fitted.volumes[i], p, s, gap))
                throw std::runtime_error("Initial terrain support unavailable");
            minimum = std::min(minimum, gap);
        }
        if (!std::isfinite(minimum))
            throw std::runtime_error("Invalid initial terrain gap");
        for (auto &b : bodies)
            b.pose.center[1] += 1 - minimum;
        const auto initial = worldCenter(bodies[0]);
        double maxAnchor = 0, maxPenetration = 0;
        const auto start = std::chrono::steady_clock::now();
        for (int tick = 0; tick < 180; ++tick) {
            if (!terrainStep(bodies, fitted, view, Point{0, -9.81, 0}))
                throw std::runtime_error("Terrain step failed");
            for (const auto &b : bodies) {
                double norm = 0;
                for (double v : b.pose.orientation) {
                    if (!std::isfinite(v))
                        throw std::runtime_error("Nonfinite rotation");
                    norm += v * v;
                }
                if (std::abs(norm - 1) > 1e-6)
                    throw std::runtime_error("Nonunit rotation");
                for (double v : b.pose.center)
                    if (!std::isfinite(v))
                        throw std::runtime_error("Nonfinite position");
                for (double v : b.linear)
                    if (!std::isfinite(v))
                        throw std::runtime_error("Nonfinite velocity");
                for (double v : b.angular)
                    if (!std::isfinite(v))
                        throw std::runtime_error("Nonfinite angular velocity");
            }
            for (std::size_t j = 0; j < fitted.launch.hinges.size(); ++j) {
                const auto &h = fitted.launch.hinges[j];
                if (h.parent < 0 || static_cast<std::size_t>(h.parent) >= j + 1)
                    throw std::runtime_error("Invalid parent");
                const auto &a = bodies[static_cast<std::size_t>(h.parent)], &b = bodies[j + 1];
                const auto ar = rotateVector(a.pose.orientation, h.a1),
                           br = rotateVector(b.pose.orientation, h.a2);
                double d2 = 0;
                for (int k = 0; k < 3; ++k) {
                    double d = b.pose.center[k] + br[k] - a.pose.center[k] - ar[k];
                    d2 += d * d;
                }
                if (!std::isfinite(d2))
                    throw std::runtime_error("Invalid anchor");
                maxAnchor = std::max(maxAnchor, std::sqrt(d2));
            }
        }
        const double timeUs =
            std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - start).count() / 180;
        // Independent terrain oracle, checking every hull vertex at the final tick.
        for (std::size_t i = 0; i < bodies.size(); ++i) {
            const auto &volume = fitted.volumes[i];
            if (volume.samples == 0) {
                auto part = fitted.launch.parts[i];
                part.body = bodies[i].pose;
                Point s{};
                if (!supportPoint(part, volume, Point{0, -1, 0}, s))
                    throw std::runtime_error("Capsule support failed");
                const double h = frame.heightAt(static_cast<float>(s[0]), static_cast<float>(s[2]));
                if (!std::isfinite(h))
                    throw std::runtime_error("Oracle outside terrain");
                maxPenetration = std::max(maxPenetration, h - s[1]);
            } else {
                for (const auto &vertex : volume.hull) {
                    const auto p = rotateVector(bodies[i].pose.orientation, vertex);
                    const auto &c = bodies[i].pose.center;
                    const double h =
                        frame.heightAt(static_cast<float>(c[0] + p[0]), static_cast<float>(c[2] + p[2]));
                    if (!std::isfinite(h) || !std::isfinite(p[1]))
                        throw std::runtime_error("Oracle outside terrain");
                    maxPenetration = std::max(maxPenetration, h - c[1] - p[1]);
                }
            }
        }
        const auto final = worldCenter(bodies[0]);
        if (!std::isfinite(final[1]))
            throw std::runtime_error("Invalid final center");
        if (newCalls != mark)
            throw std::runtime_error("Terrain step allocated");
        if (maxPenetration > .0001 || maxAnchor > .001 || initial[1] - final[1] < .5)
            throw std::runtime_error("Unstable terrain landing");
        std::cout << "terrain biome=" << biome << " maxPenetrationFinal=" << maxPenetration
                  << " stepUs=" << timeUs << " maxAnchor=" << maxAnchor
                  << " descent=" << initial[1] - final[1] << " newCalls=0\n";
    }
}
} // namespace wild::physics
