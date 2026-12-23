#pragma once
#include "../../motion/collider-pose.h"
#include "ragdoll-data.h"
#include "launch-reference.h"
#include "fall-recovery-reference.h"
#include "motion-file.h"
#include <json.hpp>
#include <filesystem>
#include <fstream>
#include <iostream>

namespace wild::physics {
inline void checkMovingColliders(const animation::MotionAsset &asset, const animation::RecoveryClip &recovery,
                                 const std::filesystem::path &path, const nlohmann::json &ref,
                                 const nlohmann::json &fittedRef, const std::size_t &newCalls) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    std::ifstream in(path, std::ios::binary | std::ios::ate);
    const auto size = in.tellg();
    require(size > 0 && size <= 72 + 32 + 4096 * 36, "Missing or invalid WGC1");
    std::vector<std::uint8_t> bytes(static_cast<std::size_t>(size));
    in.seekg(0);
    require(bool(in.read(reinterpret_cast<char *>(bytes.data()), size)), "Short WGC1");
    const auto data = readColliders(bytes.data(), bytes.size());
    const auto links = bindLinks(asset, ragdollSpecs);
    const auto &rig = asset.rig;
    motion::ColliderPose sampler(asset, data);
    std::vector<motion::Matrix> world(rig.nodeCount());
    std::vector<motion::JointMatrix> palette(rig.jointCount());
    std::vector<motion::Transform> bones(asset.rest.size());
    const auto it = std::find(asset.clipNames.begin(), asset.clipNames.end(), "Running");
    require(it != asset.clipNames.end(), "Missing Running");
    const auto &clip = asset.clips[it - asset.clipNames.begin()];
    const Point origin{3, 2, -4};
    motion::PoseView pose{{}, {}, bones.data(), bones.size()};
    std::copy(origin.begin(), origin.end(), pose.root.v.begin());
    BodyFrame frame{};
    motion::CollisionVolumes out{};
    require(ref.is_array() && ref.size() == out.size(), "Moving shape count");
    require(!sampler.fit(nullptr, world.size(), origin, frame, out), "Null world accepted");
    const auto before = newCalls;
    require(clip.sample(.23, asset.rest.data(), bones.data(), bones.size()) &&
                rig.evaluate(pose, world.data(), world.size(), palette.data(), palette.size()) &&
                captureFrame(links, world.data(), world.size(), origin, frame),
            "Running capture");
    require(!sampler.fit(world.data(), world.size() - 1, origin, frame, out), "Short world accepted");
    require(sampler.fit(world.data(), world.size(), origin, frame, out), "Moving fit");
    require(before == newCalls, "Moving fit allocated");
    std::cout << asset.species << " fitted ";
    const auto launch = checkLaunch(frame, links, ragdollSpecs, fittedRef, newCalls, &out);
    const auto support = animation::loadSupportFile(path.parent_path() / (asset.species + ".recovery.wgs1"));
    const auto skin = animation::loadSupportFile(path.parent_path() / (asset.species + ".contact.wgs1"));
    checkFallRecovery(asset, recovery, support, skin, links, frame, launch, pose, newCalls);
    double worst = 0;
    auto compare = [&](double v, double want) {
        const double delta = std::abs(v - want);
        if (!(delta <= 1e-8)) {
            std::cerr << asset.species << " got " << v << " expected " << want << '\n';
            throw std::runtime_error("Moving collider mismatch");
        }
        worst = std::max(worst, delta);
    };
    std::size_t points = 0, fitted = 0;
    for (std::size_t i = 0; i < out.size(); ++i) {
        const auto &shape = out[i];
        const auto &target = ref.at(i);
        points += data.groups[i].size();
        if (target.is_null()) {
            require(shape.samples == 0 && data.groups[i].size() < 8, "Moving fallback");
            continue;
        }
        ++fitted;
        require(shape.samples == data.groups[i].size() && shape.samples == target.at("samples") &&
                    shape.samples >= 8,
                "Moving support count");
        compare(shape.radius, target.at("radius").get<double>());
        compare(shape.halfHeight, target.at("halfHeight").get<double>());
        for (int k = 0; k < 3; ++k)
            compare(shape.offset[k], target.at("offset").at(k).get<double>());
        const auto &hull = target.at("hull");
        require(hull.size() == 3 * shape.hull.size(), "Moving hull size");
        for (std::size_t j = 0; j < shape.hull.size(); ++j)
            for (int k = 0; k < 3; ++k)
                compare(shape.hull[j][k], hull.at(3 * j + k).get<double>());
    }
    require(fitted > 0, "No moving fits");
    std::cout << asset.species << " movingFits=" << fitted << " reducedPoints=" << points
              << " wgcBytes=" << size << " maxMovingError=" << worst << " movingNewCalls=0\n";
}
} // namespace wild::physics
