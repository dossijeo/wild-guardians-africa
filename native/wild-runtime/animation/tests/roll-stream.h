#pragma once
#include "recovery-launch.h"
#include "../motion-file.h"
#include "../../motion/impact-sequence.h"
#include "../../motion/palette-exchange.h"
#include <array>
#include <chrono>
#include <filesystem>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::animation {
template <class Consume, class Finish>
void streamRoll(const MotionAsset &asset, const std::filesystem::path &packs, const WorldFrame &frame,
                float x, float z, const RecoveryLaunch &launch, const RecoveryClip &recovery,
                const SupportAsset &samples, Consume consume, Finish finish) {
    const auto *world = &frame;
    const auto data = motion_file_detail::readBounded(packs / (asset.species + ".wgc1"), 72 + 32 + 4096 * 36);
    const auto colliders = physics::readColliders(data.data(), data.size());
    auto cycle = std::make_unique<motion::ImpactSequence>(asset, colliders, recovery, samples);
    motion::PaletteExchange exchange(1, asset.rig.jointCount());
    std::vector<physics::TerrainTile> tiles;
    tiles.reserve(frame.chunks.size());
    for (const auto &chunk : frame.chunks)
        tiles.push_back({chunk.cx, chunk.cz, chunk.heights.data(), chunk.heights.size()});
    const physics::TerrainView terrain{tiles.data(), tiles.size()};
    auto surface = [](void *context, double px, double pz) -> double {
        return (*static_cast<const WorldFrame **>(context))
            ->heightAt(static_cast<float>(px), static_cast<float>(pz));
    };
    const double y = frame.heightAt(x, z);
    const physics::Hit hit{10.1, {double(x) + .38, y + .5, double(z) + .24}, {.9682458366, -.25, 0}, y, 2.};
    if (!cycle->start(1, launch.standing(), hit, 1.))
        throw std::runtime_error("Roll sequence start failed");
    using Clock = std::chrono::steady_clock;
    double workUs = 0, callbackUs = 0;
    std::uint64_t sequence = 0;
    std::vector<motion::JointMatrix> scratch(asset.rig.jointCount());
    auto publish = [&](const char *label) {
        auto start = Clock::now();
        const auto row = cycle->project(surface, &world, scratch.data(), scratch.size());
        if (!row.data || row.id != 1 || !exchange.publish(++sequence, &row, 1))
            throw std::runtime_error("Roll palette publication failed");
        workUs += std::chrono::duration<double, std::micro>(Clock::now() - start).count();
        if (label) {
            auto borrowed = exchange.acquire();
            if (!borrowed.batch || borrowed.sequence != sequence)
                throw std::runtime_error("Roll palette acquisition failed");
            start = Clock::now();
            try {
                consume(label, borrowed);
            } catch (...) {
                exchange.release();
                throw;
            }
            callbackUs += std::chrono::duration<double, std::micro>(Clock::now() - start).count();
            exchange.release();
        }
    };
    publish("start");
    bool fallen = false, turn = false, rise = false, mid = false, end = false;
    std::uint64_t riseStart = 0;
    for (std::uint64_t i = 0; i < 1100 && !end; i++) {
        const auto dt =
            std::chrono::nanoseconds((1000000000LL * (i + 1) + 59) / 60 - (1000000000LL * i + 59) / 60);
        const auto start = Clock::now();
        if (!cycle->advance(dt, 1, terrain, surface, &world))
            throw std::runtime_error("Roll fixed step failed");
        workUs += std::chrono::duration<double, std::micro>(Clock::now() - start).count();
        if (cycle->phase() == motion::ImpactPhase::generic)
            throw std::runtime_error(asset.species + " roll timed out after " +
                                     std::to_string(cycle->rollTicks()) + " ticks");
        const char *label = nullptr;
        if (!fallen && cycle->phase() == motion::ImpactPhase::rolling) {
            fallen = true;
            label = "fallen";
        } else if (fallen && !turn && cycle->rollTicks() == 5) {
            turn = true;
            label = "turn";
        } else if (!rise && cycle->phase() == motion::ImpactPhase::rising) {
            rise = true;
            riseStart = cycle->ticks();
            label = "rise";
        } else if (rise && !mid && cycle->phase() == motion::ImpactPhase::rising &&
                   cycle->ticks() - riseStart == 132) {
            mid = true;
            label = "mid";
        } else if (cycle->complete()) {
            end = true;
            label = "end";
        }
        publish(label);
    }
    if (!(fallen && turn && rise && mid && end))
        throw std::runtime_error("Roll capture incomplete within 1100 ticks");
    std::cout << asset.species << " fallTicks=" << cycle->fallTicks() << " rollTicks=" << cycle->rollTicks()
              << " totalTicks=" << cycle->ticks() << " step_publish_us=" << workUs
              << " callback_us=" << callbackUs << '\n';
    finish(cycle->completedPose(), surface, &world);
}
template <class Consume>
void streamRoll(const MotionAsset &asset, const std::filesystem::path &packs, const WorldFrame &frame,
                float x, float z, const RecoveryLaunch &launch, const RecoveryClip &recovery,
                const SupportAsset &samples, Consume consume) {
    streamRoll(asset, packs, frame, x, z, launch, recovery, samples, consume,
               [](const motion::PoseView &, Surface, void *) {});
}
} // namespace wild::animation
