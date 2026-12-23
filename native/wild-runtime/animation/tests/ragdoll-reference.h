#pragma once
#include "ragdoll-data.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>
namespace wild::physics {
inline void checkRagdoll(const animation::MotionAsset &asset, const nlohmann::json &ref,
                         const std::size_t &newCalls) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    const auto links = bindLinks(asset, ragdollSpecs);
    const auto &expected = ref.at("links");
    require(expected.size() == links.size() && ref.at("cases").size() == 7, "Incomplete ragdoll reference");
    double worst = 0;
    auto compare = [&](double value, double target) {
        const double error = std::abs(value - target);
        require(std::isfinite(error), "Nonfinite ragdoll error");
        worst = std::max(worst, error);
    };
    std::size_t virtualTips = 0;
    for (std::size_t i = 0; i < links.size(); ++i) {
        const auto &item = expected.at(i);
        const auto &link = links[i];
        require(link.bone == item.at("bone") && link.tip == item.at("tip") &&
                    link.parent == item.at("parent") && link.virtualTip == item.at("virtualTip"),
                "Incorrect ragdoll joint");
        if (link.virtualTip) {
            ++virtualTips;
            for (std::size_t c = 0; c < 3; c++)
                compare(link.localTip[c], item.at("localTip").at(c).get<double>());
        }
    }
    std::vector<motion::Transform> bones(asset.rest.size());
    std::vector<motion::Matrix> world(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> palette(asset.rig.jointCount());
    BodyFrame frame{};
    for (const auto &row : ref.at("cases")) {
        const auto name = row.at("clip").get<std::string>();
        const auto time = row.at("time").get<double>();
        const auto origin = row.at("origin").get<Point>();
        const auto index = std::find(asset.clipNames.begin(), asset.clipNames.end(), name);
        const auto before = newCalls;
        if (name.empty())
            std::copy(asset.rest.begin(), asset.rest.end(), bones.begin());
        else
            require(index != asset.clipNames.end() &&
                        asset.clips[index - asset.clipNames.begin()].sample(time, asset.rest.data(),
                                                                            bones.data(), bones.size()),
                    "Ragdoll clip");
        const motion::PoseView pose{{}, {}, bones.data(), bones.size()};
        require(asset.rig.evaluate(pose, world.data(), world.size(), palette.data(), palette.size()),
                "Ragdoll rig evaluation");
        require(captureFrame(links, world.data(), world.size(), origin, frame), "Ragdoll capture");
        require(before == newCalls, "Ragdoll sampling allocated");
        for (std::size_t i = 0; i < frame.size(); i++) {
            const auto &segment = frame[i];
            for (std::size_t c = 0; c < 3; ++c) {
                compare(segment.start[c], row.at("start").at(i).at(c).get<double>());
                compare(segment.end[c], row.at("end").at(i).at(c).get<double>());
            }
            compare(segment.length, row.at("lengths").at(i).get<double>());
            const auto &q = row.at("offsets");
            double dot = 0;
            for (std::size_t c = 0; c < 4; ++c)
                dot += segment.offset[c] * q.at(i * 4 + c).get<double>();
            for (std::size_t c = 0; c < 4; ++c)
                compare(segment.offset[c], (dot < 0 ? -1 : 1) * q.at(i * 4 + c).get<double>());
        }
    }
    std::cout << asset.species << " ragdollFrames=7 virtualTips=" << virtualTips
              << " maxSegmentError=" << worst << " captureNewCalls=0\n";
    require(worst <= 2e-5, "Ragdoll capture differs from reference");
}
} // namespace wild::physics
