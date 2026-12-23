#pragma once
#include "../../motion/exit-blend.h"
#include "count-new.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline void benchmarkExit(const MotionAsset &asset, const motion::PoseView &pose) {
    const char *enabled = std::getenv("WG_EXIT_BENCH");
    if (!enabled || std::strcmp(enabled, "1") != 0)
        return;
    if (!pose.bones || pose.count != asset.rig.boneCount() || !pose.count)
        throw std::runtime_error("Exit benchmark invalid pose");
    std::vector<motion::Transform> destination(pose.bones, pose.bones + pose.count);
    motion::PoseView target{pose.root, pose.model, destination.data(), destination.size()};
    target.root.v[0] += 1.;
    target.root.v[2] += .5;
    target.root.v[3] = 0.;
    target.root.v[4] = std::sin(.4);
    target.root.v[5] = 0.;
    target.root.v[6] = std::cos(.4);
    destination.back().v[0] += .15;
    auto blend = std::make_unique<motion::ExitBlend>(asset);
    if (!blend->start(1, pose, 10.))
        throw std::runtime_error("Exit benchmark start failed");
    for (unsigned i = 0; i < 20; ++i)
        if (!blend->sample(1, target, 10.01))
            throw std::runtime_error("Exit benchmark warmup failed");
    std::array<double, 15> samples{};
    double checksum = 0.;
    const auto calls = allocation_test::calls;
    const auto bytes = allocation_test::bytes;
    for (std::size_t batch = 0; batch < samples.size(); ++batch) {
        const auto start = std::chrono::steady_clock::now();
        for (std::size_t i = 0; i < 100; ++i) {
            const auto ordinal = batch * 100 + i;
            const double elapsed = 10.02 + double(ordinal) * .00017;
            if (!blend->sample(1, target, elapsed))
                throw std::runtime_error("Exit benchmark sample failed");
            const auto row = blend->actorPalette();
            if (!row.data || !row.count)
                throw std::runtime_error("Exit benchmark palette missing");
            checksum += row.data[ordinal % row.count].v[ordinal % 16];
        }
        const auto end = std::chrono::steady_clock::now();
        samples[batch] = std::chrono::duration<double, std::micro>(end - start).count() / 100.;
    }
    const auto newCalls = allocation_test::calls - calls;
    const auto newBytes = allocation_test::bytes - bytes;
    if (!std::isfinite(checksum) || blend->complete())
        throw std::runtime_error("Exit benchmark invalid result");
    std::sort(samples.begin(), samples.end());
    const auto previous = std::cout.precision(17);
    std::cout << "EXIT_BENCH species=" << asset.species << " samples=1500 batches=15 median_us=" << samples[7]
              << " p95_us=" << samples[14] << " new_calls=" << newCalls << " new_bytes=" << newBytes
              << " checksum=" << checksum << '\n';
    std::cout.precision(previous);
}
} // namespace wild::animation
