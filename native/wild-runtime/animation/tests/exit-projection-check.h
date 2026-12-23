#pragma once
#include "exit-stream.h"
#include "../../motion/project-palette.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline void checkExitProjection(const MotionAsset &asset, const SupportAsset &support,
                                const motion::PoseView &pose) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    struct Captured {
        std::array<double, 3> origin{};
        std::array<motion::JointMatrix, 80> matrices{};
        std::size_t count = 0;
    };
    std::array<Captured, 4> frames{};
    std::vector<motion::Matrix> scratch(asset.rig.nodeCount());
    std::vector<motion::JointMatrix> expected(asset.rig.jointCount());
    check(pose.bones &&
              asset.rig.evaluate(pose, scratch.data(), scratch.size(), expected.data(), expected.size()),
          "exit input pose evaluation");
    const char *labels[] = {"enter", "half", "end", "ordinary"};
    std::size_t index = 0;
    std::uint64_t last = 0;
    WorldActor actor{};
    actor.id = "exit-projection";
    actor.model = asset.species;
    actor.motionId = 1;
    actor.yaw = 0;
    actor.scale = 1;
    streamExit(asset, support, pose, flat, nullptr, [&](const char *label, const motion::PaletteFrame &row) {
        check(index < frames.size() && label && std::strcmp(label, labels[index]) == 0 &&
                  row.sequence == index + 1 && row.batch && row.batch->size() == 1 && row.batch->id(0) == 1,
              "exit stream label, sequence or identity");
        check(motion::projectPalette(row, last, &actor, 1) && actor.motionId == 1 && actor.bones.empty() &&
                  actor.motionIndex == 0,
              "exit actor projection");
        last = row.sequence;
        const auto n = row.batch->count(0), off = row.batch->offset(0);
        check(n == expected.size() && n <= frames[index].matrices.size() && off + n <= row.batch->used(),
              "exit palette range");
        auto &out = frames[index];
        out.count = n;
        out.origin = row.batch->origin(0);
        check(actor.x == static_cast<float>(out.origin[0]) && actor.y == static_cast<float>(out.origin[1]) &&
                  actor.z == static_cast<float>(out.origin[2]),
              "exit projected origin");
        std::copy_n(row.batch->data() + off, n, out.matrices.data());
        for (std::size_t j = 0; j < n; ++j)
            for (float v : out.matrices[j].v)
                check(std::isfinite(v), "nonfinite exit matrix");
        ++index;
    });
    check(index == frames.size(), "incomplete exit stream");
    double startDifference = 0., finalDifference = 0., midFromStart = 0., midFromEnd = 0.;
    for (std::size_t j = 0; j < expected.size(); ++j)
        for (int k = 0; k < 16; ++k) {
            const bool position = k >= 12 && k <= 14;
            const auto world = [&](const Captured &f) {
                return double(f.matrices[j].v[k]) + (position ? f.origin[k - 12] : 0.);
            };
            const double initial = double(expected[j].v[k]) + (position ? pose.root.v[k - 12] : 0.);
            check(std::isfinite(initial), "nonfinite expected matrix");
            startDifference = std::max(startDifference, std::abs(world(frames[0]) - initial));
            finalDifference = std::max(finalDifference, std::abs(world(frames[2]) - world(frames[3])));
            midFromStart = std::max(midFromStart, std::abs(world(frames[1]) - world(frames[0])));
            midFromEnd = std::max(midFromEnd, std::abs(world(frames[1]) - world(frames[2])));
        }
    check(startDifference <= 2e-5, "exit enter differs from input world pose");
    check(finalDifference <= 2e-5, "exit end differs from ordinary world pose");
    check(midFromStart > 2e-5 && midFromEnd > 2e-5, "exit midpoint did not change");
}
} // namespace wild::animation
