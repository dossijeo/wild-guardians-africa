#pragma once
#include "../../physics/body-binding.h"
#include "ragdoll-data.h"
#include "launch-reference.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>
namespace wild::physics {
inline void checkBodies(const animation::MotionAsset &asset, const nlohmann::json &ref,
                        const nlohmann::json &launch, const std::size_t &newCalls) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    const auto links = bindLinks(asset, ragdollSpecs);
    const auto &original = ref.at("original");
    const auto &modified = ref.at("modified");
    require(original.size() == 98 && modified.size() == 98 && ref.at("cases").size() == 3,
            "Missing body references");
    double worst = 0;
    auto compare = [&](double value, double target) {
        const double error = std::abs(value - target);
        require(std::isfinite(error), "Nonfinite body error");
        worst = std::max(worst, error);
    };
    const Point origin{3, 2, -4};
    std::vector<motion::Transform> bones(asset.rest.size());
    std::vector<motion::Matrix> world(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> palette(asset.rig.jointCount());
    motion::PoseView pose{{}, {}, bones.data(), bones.size()};
    std::copy(origin.begin(), origin.end(), pose.root.v.begin());
    BodyBinding binding(asset, links);
    auto evaluate = [&](const motion::PoseView &input) {
        require(asset.rig.evaluate(input, world.data(), world.size(), palette.data(), palette.size()),
                "Body rig evaluation");
    };
    auto sample = [&](std::string_view clip, double t) {
        const auto i = std::find(asset.clipNames.begin(), asset.clipNames.end(), clip);
        require(i != asset.clipNames.end() && asset.clips[i - asset.clipNames.begin()].sample(
                                                  t, asset.rest.data(), bones.data(), bones.size()),
                "Body clip missing");
        evaluate(pose);
    };
    BodyFrame frame{};
    BodySnapshot snapshot{};
    const auto before = newCalls;
    sample("Walking", .1);
    require(captureFrame(links, world.data(), world.size(), origin, frame) && binding.bind(pose, frame),
            "Body capture/bind");
    sample("Running", .23);
    require(snapshotBodies(links, world.data(), world.size(), origin, frame, snapshot), "Body snapshot");
    require(before == newCalls, "Body snapshot allocated");
    for (std::size_t i = 0; i < snapshot.size(); ++i) {
        auto &body = snapshot[i];
        const auto j = i * 7;
        for (std::size_t c = 0; c < 3; c++) {
            compare(body.center[c], original.at(j + c).get<double>());
            body.center[c] = modified.at(j + c).get<double>();
        }
        double dot = 0;
        for (std::size_t c = 0; c < 4; c++)
            dot += body.orientation[c] * original.at(j + 3 + c).get<double>();
        for (std::size_t c = 0; c < 4; c++) {
            compare(body.orientation[c], (dot < 0 ? -1 : 1) * original.at(j + 3 + c).get<double>());
            body.orientation[c] = modified.at(j + 3 + c).get<double>();
        }
    }
    sample("Walking", .31);
    double movement = 0;
    const auto unmodified = world;
    for (const auto &row : ref.at("cases")) {
        const auto weight = row.at("weight").get<double>();
        const auto &target = row.at("world");
        require(target.size() == world.size(), "Body reference layout");
        const auto start = newCalls;
        require(binding.apply(pose, snapshot, weight), "Body apply");
        evaluate(binding.view());
        require(start == newCalls, "Body apply allocated");
        for (std::size_t i = 0; i < world.size(); i++)
            for (std::size_t k = 0; k < 16; k++) {
                const double actual = world[i].v[k] + (k >= 12 && k < 15 ? origin[k - 12] : 0.);
                compare(actual, target.at(i).at(k).get<double>());
                if (weight == 1)
                    movement = std::max(movement, std::abs(world[i].v[k] - unmodified[i].v[k]));
            }
    }
    std::cout << asset.species << " bodyWeights=3 change=" << movement << " maxBodyError=" << worst
              << " bodyNewCalls=0\n";
    std::cout << asset.species << " ";
    checkLaunch(frame, links, ragdollSpecs, launch, newCalls);
    require(worst <= 2e-5 && movement > 1e-4, "Body binding comparison");
}
} // namespace wild::physics
