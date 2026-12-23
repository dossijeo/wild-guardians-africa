#pragma once
#include "impact-delta.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::animation {
inline void checkImpactDelta(const MotionAsset &asset, const motion::PoseView &pose) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    ImpactDeltaReader reader(asset);
    std::vector<motion::Matrix> scratch(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> reference(asset.rig.jointCount());
    std::vector<motion::JointMatrix> native(asset.rig.jointCount());
    check(reference.size() >= 2 && asset.jointNames.size() == reference.size() &&
              asset.rig.evaluate(pose, scratch.data(), scratch.size(), reference.data(), reference.size()),
          "impact delta fixture");
    const auto hipIt =
        std::find_if(asset.jointNames.begin(), asset.jointNames.end(), [](const std::string &n) {
            return n == "Hips" || n == "mixamorigHips" || n == "mixamorig:Hips" || n == "mixamorig_Hips";
        });
    check(hipIt != asset.jointNames.end(), "impact delta Hips joint missing");
    const auto hip = static_cast<std::size_t>(hipIt - asset.jointNames.begin());
    const auto secondary = hip == 0 ? std::size_t(1) : std::size_t(0);
    std::copy(reference.begin(), reference.end(), native.begin());
    const std::array<double, 3> refOrigin{pose.root.v[0], pose.root.v[1], pose.root.v[2]};
    motion::ActorPalette row{71, refOrigin, native.data(), native.size()};
    const auto length = reference.size() * 16;
    std::vector<float> flat(length);
    for (std::size_t i = 0; i < reference.size(); ++i)
        std::copy_n(&reference[i].v[0], 16, flat.data() + i * 16);
    const auto *raw = flat.data();
    const auto allocations = allocation_test::calls;
    ImpactDelta delta{};
    check(reader.compare(row, refOrigin, raw, length, delta) && delta.hip == 0 && delta.horizontal == 0 &&
              delta.vertical == 0 && delta.maxJoint == 0 && delta.maxRelative == 0,
          "identical delta");
    row.origin = {refOrigin[0] + 1., refOrigin[1] + 2., refOrigin[2] - 2.};
    check(reader.compare(row, refOrigin, raw, length, delta) && std::abs(delta.hip - 3.) < 1e-10 &&
              std::abs(delta.horizontal - std::sqrt(5.)) < 1e-10 && std::abs(delta.vertical - 2.) < 1e-10 &&
              std::abs(delta.maxJoint - 3.) < 1e-10 && delta.maxRelative < 1e-10,
          "translation delta");
    native[secondary].v[12] += .5f;
    check(reader.compare(row, refOrigin, raw, length, delta) && std::abs(delta.hip - 3.) < 1e-10 &&
              std::abs(delta.maxJoint - std::sqrt(10.25)) < 1e-5 && std::abs(delta.maxRelative - .5) < 1e-5 &&
              delta.worst == secondary,
          "secondary joint delta");
    const auto saved = delta;
    auto unchanged = [&] {
        return delta.hip == saved.hip && delta.horizontal == saved.horizontal &&
               delta.vertical == saved.vertical && delta.maxJoint == saved.maxJoint &&
               delta.maxRelative == saved.maxRelative && delta.worst == saved.worst;
    };
    check(!reader.compare(row, refOrigin, nullptr, length, delta) && unchanged(),
          "null matrix changed output");
    check(!reader.compare(row, refOrigin, raw, length - 1, delta) && unchanged(),
          "short matrix changed output");
    auto badOrigin = refOrigin;
    badOrigin[1] = std::numeric_limits<double>::quiet_NaN();
    check(!reader.compare(row, badOrigin, raw, length, delta) && unchanged(),
          "invalid origin changed output");
    auto bad = row;
    bad.data = nullptr;
    check(!reader.compare(bad, refOrigin, raw, length, delta) && unchanged(), "null palette changed output");
    bad = row;
    --bad.count;
    check(!reader.compare(bad, refOrigin, raw, length, delta) && unchanged(), "short palette changed output");
    const float prior = native[secondary].v[12];
    native[secondary].v[12] = std::numeric_limits<float>::infinity();
    check(!reader.compare(row, refOrigin, raw, length, delta) && unchanged(), "invalid joint changed output");
    native[secondary].v[12] = prior;
    check(allocation_test::calls == allocations, "impact delta compare allocated");
}
} // namespace wild::animation
