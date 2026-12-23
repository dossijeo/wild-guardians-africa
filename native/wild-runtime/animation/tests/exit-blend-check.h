#pragma once
#include "../../motion/exit-blend.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <limits>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline void checkExitBlend(const MotionAsset &asset, const motion::PoseView &pose) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto blend = std::make_unique<motion::ExitBlend>(asset);
    check(pose.bones && pose.count == asset.rig.boneCount() && pose.count <= 80, "exit source pose");
    const auto hip =
        std::find_if(asset.boneNames.begin(), asset.boneNames.end(), [](const std::string &name) {
            return name == "Hips" || name == "mixamorig:Hips" || name == "mixamorig_Hips";
        });
    check(hip != asset.boneNames.end() && pose.count > 1, "exit Hips or non-hip bone missing");
    const std::size_t hipIndex = static_cast<std::size_t>(hip - asset.boneNames.begin());
    const std::size_t other = hipIndex == 0 ? 1 : 0;
    std::array<motion::Transform, 80> source{}, original{}, targetBones{};
    std::copy_n(pose.bones, pose.count, source.data());
    original = source;
    targetBones = source;
    targetBones[other].v[0] += .4;
    for (int k = 3; k <= 6; ++k)
        targetBones[other].v[k] = -targetBones[other].v[k];
    motion::PoseView input{pose.root, pose.model, source.data(), pose.count};
    motion::PoseView target{pose.root, pose.model, targetBones.data(), pose.count};
    target.root.v[0] += 1.;
    target.root.v[4] = std::sin(.4);
    target.root.v[5] = 0.;
    target.root.v[6] = std::cos(.4);
    std::vector<motion::Matrix> scratch(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> expected(asset.rig.jointCount());
    const auto allocations = allocation_test::calls;
    check(!blend->start(0, input, 10.) && !blend->view().bones, "zero id accepted");
    check(!blend->start(71, input, 10., 0.) && !blend->view().bones, "invalid duration accepted");
    check(blend->start(71, input, 10.) && !blend->complete(), "exit start");
    const auto start = blend->view();
    check(start.bones && start.count == pose.count && blend->actorPalette().id == 71,
          "exit initial view missing");
    check(std::memcmp(source.data(), original.data(), pose.count * sizeof(motion::Transform)) == 0,
          "start mutated source");
    source[other].v[0] += 100.;
    check(std::abs(blend->view().bones[other].v[0] - original[other].v[0]) < 1e-8, "source pose not copied");
    check(!blend->start(72, target, 11.), "active exit replaced");
    check(blend->sample(71, target, 10.15), "exit midpoint");
    const auto mid = blend->view();
    check(mid.bones && mid.count == pose.count && !blend->complete() &&
              std::abs(mid.bones[other].v[0] - (original[other].v[0] + .2)) < 1e-6,
          "midpoint smoothstep");
    double dot = 0.;
    for (int k = 3; k <= 6; ++k)
        dot += mid.bones[other].v[k] * original[other].v[k];
    check(std::abs(std::abs(dot) - 1.) < 1e-6, "antipodal quaternion took long path");
    const auto before = blend->actorPalette();
    check(before.data && before.count <= 80, "exit midpoint palette");
    std::array<motion::JointMatrix, 80> snapshot{};
    const auto n = before.count;
    const auto origin = before.origin;
    std::memcpy(snapshot.data(), before.data, n * sizeof(motion::JointMatrix));
    auto unchanged = [&] {
        const auto row = blend->actorPalette();
        return row.id == 71 && row.data && row.count == n && row.origin == origin &&
               std::memcmp(row.data, snapshot.data(), n * sizeof(motion::JointMatrix)) == 0 &&
               !blend->complete();
    };
    check(!blend->sample(72, target, 10.16) && unchanged(), "wrong id mutated exit");
    check(!blend->sample(71, target, 10.14) && unchanged(), "clock reversed exit");
    check(!blend->sample(71, target, std::numeric_limits<double>::quiet_NaN()) && unchanged(),
          "invalid time mutated exit");
    auto shortTarget = target;
    --shortTarget.count;
    check(!blend->sample(71, shortTarget, 10.16) && unchanged(), "short target mutated exit");
    const double saved = targetBones[other].v[0];
    targetBones[other].v[0] = std::numeric_limits<double>::quiet_NaN();
    check(!blend->sample(71, target, 10.16) && unchanged(), "invalid target mutated exit");
    targetBones[other].v[0] = saved;
    const auto oldBone = targetBones[other];
    targetBones[other].v[6] = 3.;
    check(!blend->sample(71, target, 10.16) && unchanged(), "nonunit rotation mutated exit");
    targetBones[other] = oldBone;
    check(blend->sample(71, target, 10.3) && blend->complete(), "exit completion");
    const auto final = blend->actorPalette();
    check(final.data && final.count == expected.size() &&
              asset.rig.evaluate(target, scratch.data(), scratch.size(), expected.data(), expected.size()),
          "target palette evaluation");
    for (std::size_t j = 0; j < final.count; ++j)
        for (int k = 0; k < 16; ++k) {
            const bool position = k >= 12 && k <= 14;
            const double a = final.data[j].v[k] + (position ? final.origin[k - 12] : 0.);
            const double b = expected[j].v[k] + (position ? target.root.v[k - 12] : 0.);
            check(std::isfinite(a) && std::isfinite(b) && std::abs(a - b) < 1e-4,
                  "completed world pose differs from target");
        }
    check(!blend->sample(71, target, 10.4), "sample after completion accepted");
    blend->reset();
    check(!blend->view().bones && !blend->actorPalette().data && !blend->complete(), "exit reset");
    check(blend->start(72, target, 11.) && blend->actorPalette().id == 72, "exit restart");
    check(blend->species() == asset.species && blend->elapsed() == 11., "exit source metadata");
    blend->reset();
    check(blend->start(73, target, 4700.) && blend->sample(73, target, 4700.3) && blend->complete() &&
              blend->elapsed() == 4700.3,
          "absolute campaign deadline");
    blend->reset();
    check(allocation_test::calls == allocations, "exit blend allocated");
}
} // namespace wild::animation
