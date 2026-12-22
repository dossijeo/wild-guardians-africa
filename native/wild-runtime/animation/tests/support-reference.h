#pragma once
#include "../support.h"
#include "../../motion/animal-playback.h"
#include "walk-data.h"
#include <json.hpp>
#include <filesystem>
#include <fstream>
#include <iostream>

namespace wild::animation {
inline void checkSupport(const MotionAsset &asset, const nlohmann::json &ref,
                         const std::filesystem::path &path) {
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
    const auto &support = ref.at("support");
    const auto &rig = asset.rig;
    require(data.species == asset.species && data.jointCount == rig.jointCount() &&
                data.ground.size() == support.at("ground") && data.feet.size() == support.at("feet") &&
                support.at("cases").size() == 60,
            "Support data mismatch");
    const auto durations = ref.at("actions").at("durations").get<std::vector<double>>();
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
    double worst = 0;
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
        lifted += lift.ground > 1e-5;
        supported += lift.terrain > 1e-5;
        worst = std::max({worst, std::abs(lift.ground - test.at("groundLift").get<double>()),
                          std::abs(lift.terrain - test.at("terrainLift").get<double>())});
    }
    std::cout << asset.species << " ground=" << lifted << " terrain=" << supported
              << " maxLiftError=" << worst << '\n';
    require(worst <= 2e-5 && supported > 0, "Support comparison");
}
} // namespace wild::animation
