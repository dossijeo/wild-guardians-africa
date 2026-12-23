#pragma once
#include "../support.h"
#include "impact-pose-reference.h"
#include "animal-palette-reference.h"
#include "../../motion/animal-playback.h"
#include "../../motion/animal-sampler.h"
#include "actions-data.h"
#include "walk-data.h"
#include <json.hpp>
#include <filesystem>
#include <fstream>
#include <iostream>

namespace wild::animation {
inline void checkSupport(const MotionAsset &asset, const nlohmann::json &ref,
                         const std::filesystem::path &path, const std::size_t &newCalls) {
    auto require = [](bool ok, const char *message) {
        if (!ok)
            throw std::runtime_error(message);
    };
    std::ifstream in(path, std::ios::binary | std::ios::ate);
    const auto size = in.tellg();
    require(size > 0 && size <= 8 * 1024 * 1024, "Missing or invalid WGS1");
    std::vector<std::uint8_t> bytes(static_cast<std::size_t>(size));
    in.seekg(0);
    require(bool(in.read(reinterpret_cast<char *>(bytes.data()), size)), "Short WGS1");
    const auto data = readSupport(bytes.data(), bytes.size());
    checkAnimalPaletteTransfer(asset, data, newCalls);
    checkImpactPoses(asset,data,ref.at("impactPoses"),newCalls);
    const auto &support = ref.at("support");
    const auto &rig = asset.rig;
    require(data.species == asset.species && data.jointCount == rig.jointCount() &&
                data.ground.size() == support.at("ground") && data.feet.size() == support.at("feet") &&
                support.at("cases").size() == 60,
            "Support data mismatch");
    const auto &expected = ref.at("actions").at("durations");
    require(expected.size() == asset.clipNames.size(), "Missing action durations");
    std::vector<double> durations;
    for (const auto &name : asset.clipNames) {
        const double seconds = actionDuration(asset.species, name);
        require(seconds > 0 && seconds == expected.at(durations.size()).get<double>(),
                "Action duration mismatch");
        durations.push_back(seconds);
    }
    require(actionDuration("unknown", "Running") == 0 && actionDuration(asset.species, "missing") == 0,
            "Unknown action");
    motion::AnimalSampler sampler(asset, data);
    motion::PoseArena arena(1, rig.boneCount());
    motion::PaletteBatch batch(1, rig.jointCount(), rig.nodeCount());
    std::vector<Matrix> local(rig.nodeCount());
    const WalkCorrection lion{local.data(), local.size(), lionSpine, nullptr};
    struct Plane {
        double x, z, slope;
    };
    auto surface = [](void *context, double x, double z) {
        const auto &p = *static_cast<const Plane *>(context);
        return 3.125 + p.slope * (x - p.x + 0.5 * (z - p.z));
    };
    double worst = 0, matrixError = 0;
    int lifted = 0, supported = 0;
    for (const auto &test : support.at("cases")) {
        const auto status = test.at("status").get<std::string>();
        motion::AnimalState animal{};
        animal.id = 41;
        animal.status = status;
        animal.x = test.at("x").get<double>();
        animal.z = test.at("z").get<double>();
        animal.heading = test.at("yaw").get<double>();
        Plane plane{animal.x, animal.z, test.at("slope").get<double>()};
        motion::Playback actor{};
        motion::AnimalPose pose{};
        require(resolveAnimal(animal, test.at("elapsed").get<double>(), surface(&plane, animal.x, animal.z),
                              asset, durations.data(), durations.size(), actor, pose),
                "Support pose selection");
        if (asset.species == "lion")
            actor.walk = &lion;
        require(samplePlayback(&actor, 1, arena, batch), "Support playback");
        Lift lift{};
        require(measureLift(data, batch.data(), batch.used(), batch.origin(0), surface, &plane, lift),
                "Support evaluation");
        require(std::isfinite(lift.ground) && std::isfinite(lift.terrain), "Nonfinite lift");
        const auto elapsed = test.at("elapsed").get<double>();
        const auto start = newCalls;
        require(sampler.sample(animal, elapsed, surface, &plane), "Grounded playback");
        require(start == newCalls, "Allocation during grounded playback");
        const auto &grounded = sampler.batch();
        const auto &world = test.at("world");
        require(grounded.size() == 1 && grounded.id(0) == actor.id && grounded.count(0) == rig.jointCount() &&
                    world.size() == grounded.used() * 16,
                "Grounded palette size");
        const auto origin = grounded.origin(0);
        for (std::size_t k = 0; k < world.size(); ++k) {
            const auto c = k % 16;
            const double actual = grounded.data()[k / 16].v[c] + (c >= 12 && c < 15 ? origin[c - 12] : 0.0);
            const double error = std::abs(actual - world.at(k).get<double>());
            require(std::isfinite(error), "Nonfinite world palette");
            matrixError = std::max(matrixError, error);
        }
        if (!lifted) {
            animal.id = 0;
            require(!sampler.sample(animal, elapsed, surface, &plane) && sampler.batch().size() == 0,
                    "Stale grounded output");
        }
        lifted += lift.ground > 1e-5;
        supported += lift.terrain > 1e-5;
        worst = std::max({worst, std::abs(lift.ground - test.at("groundLift").get<double>()),
                          std::abs(lift.terrain - test.at("terrainLift").get<double>())});
    }
    std::cout << asset.species << " ground=" << lifted << " terrain=" << supported
              << " maxLiftError=" << worst << " groundedNewCalls=0 maxWorldError=" << matrixError << '\n';
    require(worst <= 2e-5 && matrixError <= 2e-5 && lifted > 0 && supported > 0, "Support comparison");
}
} // namespace wild::animation
