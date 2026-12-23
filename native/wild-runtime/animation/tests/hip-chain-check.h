#pragma once
#include "../../motion/hip-chain.h"
#include "../../motion/matrix.h"
#include "../motion-asset.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <iostream>
#include <limits>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline void checkHipChain(const MotionAsset &asset, const motion::PoseView &pose) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    const auto &rig = asset.rig;
    require(pose.bones && pose.count == rig.boneCount() && rig.nodeCount() > 0 && rig.jointCount() > 0,
            "Invalid hip chain fixture");
    std::vector<std::unique_ptr<motion::HipChain>> chains;
    chains.reserve(rig.nodeCount());
    for (std::size_t i = 0; i < rig.nodeCount(); ++i)
        chains.push_back(std::make_unique<motion::HipChain>(rig, i));
    std::vector<motion::Matrix> world(rig.nodeCount());
    std::vector<motion::JointMatrix> palette(rig.jointCount());
    std::array<motion::PoseView, 2> poses{pose, pose};
    poses[1].root.v[0] += 13.;
    poses[1].root.v[1] -= 4.;
    poses[1].root.v[2] += 7.;
    const double s = std::sin(.35), c = std::cos(.35);
    using namespace physics::impact_rotation_detail;
    auto q = rotation(poses[1].root);
    require(normalize(q), "Invalid fixture root");
    q = product(physics::Quaternion{0, s, 0, c}, q);
    require(normalize(q), "Invalid rotated root");
    write(poses[1].root, q);
    double worst = 0;
    for (const auto &candidate : poses) {
        require(rig.evaluate(candidate, world.data(), world.size(), palette.data(), palette.size()),
                "Full rig evaluation failed");
        const auto base =
            motion::multiply(motion::compose(candidate.root, true), motion::compose(candidate.model));
        for (std::size_t i = 0; i < chains.size(); ++i) {
            motion::Matrix parent{}, actual{};
            const auto before = allocation_test::calls;
            const bool ok = chains[i]->evaluate(candidate, parent, actual);
            require(allocation_test::calls == before, "Hip chain evaluation allocated");
            require(ok, "Hip chain evaluation failed");
            const int parentNode = rig.nodes()[i].parent;
            const auto &expectedParent = parentNode < 0 ? base : world[static_cast<std::size_t>(parentNode)];
            for (int k = 0; k < 16; ++k) {
                require(std::isfinite(parent.v[k]) && std::isfinite(actual.v[k]),
                        "Nonfinite hip chain result");
                const double a = std::abs(parent.v[k] - expectedParent.v[k]),
                             b = std::abs(actual.v[k] - world[i].v[k]);
                worst = std::max({worst, a, b});
                require(a <= 1e-10 && b <= 1e-10, "Hip chain differs from full rig");
            }
            motion::Matrix unchangedParent{}, unchangedWorld{};
            unchangedParent.v.fill(17.);
            unchangedWorld.v.fill(-23.);
            const auto expectedA = unchangedParent.v, expectedB = unchangedWorld.v;
            auto invalid = candidate;
            invalid.root.v[0] = std::numeric_limits<double>::quiet_NaN();
            const auto badMark = allocation_test::calls;
            const bool bad = chains[i]->evaluate(invalid, unchangedParent, unchangedWorld);
            require(allocation_test::calls == badMark, "Rejected hip chain allocated");
            require(!bad && unchangedParent.v == expectedA && unchangedWorld.v == expectedB,
                    "Invalid root changed outputs");
            invalid = candidate;
            invalid.count = 0;
            const auto countMark = allocation_test::calls;
            const bool badCount = chains[i]->evaluate(invalid, unchangedParent, unchangedWorld);
            require(allocation_test::calls == countMark, "Rejected hip count allocated");
            require(!badCount && unchangedParent.v == expectedA && unchangedWorld.v == expectedB,
                    "Invalid count changed outputs");
        }
    }
    std::cout << "HIP_CHAIN " << asset.species << " nodes=" << chains.size() << " maxError=" << worst << '\n';
}
} // namespace wild::animation
