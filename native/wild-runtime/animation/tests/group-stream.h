#pragma once
#include "group-source.h"
#include "../../motion/impact-group.h"
#include "../../motion/impact-publish.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <filesystem>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <vector>

namespace wild::animation {
template <class Consume>
void streamGroup(const std::filesystem::path &packs, const WorldFrame &frame, float x, float z,
                 Consume consume) {
    std::array<std::unique_ptr<GroupSource>, 3> actors;
    for (unsigned i = 0; i < 3; i++)
        actors[i] = std::make_unique<GroupSource>(packs, frame, x + (int(i) - 1) * 3.6f, z, i);
    motion::ImpactGroup group;
    std::size_t joints = 0, maxJoints = 0;
    for (auto &actor : actors) {
        if (!group.attach(actor->owner))
            throw std::runtime_error("Cannot attach group actor");
        const auto n = actor->asset.rig.jointCount();
        joints += n;
        maxJoints = std::max(maxJoints, n);
    }
    motion::PaletteExchange exchange(3, joints);
    std::vector<motion::JointMatrix> scratch(maxJoints);
    std::vector<physics::TerrainTile> tiles;
    tiles.reserve(frame.chunks.size());
    for (const auto &chunk : frame.chunks)
        tiles.push_back({chunk.cx, chunk.cz, chunk.heights.data(), chunk.heights.size()});
    const physics::TerrainView terrain{tiles.data(), tiles.size()};
    const auto *world = &frame;
    auto surface = [](void *context, double px, double pz) -> double {
        return (*static_cast<const WorldFrame **>(context))
            ->heightAt(static_cast<float>(px), static_cast<float>(pz));
    };
    using Clock = std::chrono::steady_clock;
    double updateUs = 0, consumerUs = 0;
    std::vector<double> timings(4400);
    std::uint64_t sequence = 0, updateCalls = 0, steps = 0;
    auto capture = [&](const char *label) {
        if (!motion::publishImpacts(exchange, ++sequence, group, surface, &world, scratch.data(),
                                    scratch.size()))
            throw std::runtime_error("Cannot publish group");
        const auto borrowed = exchange.acquire();
        if (!borrowed.batch || borrowed.sequence != sequence || borrowed.batch->size() != 3)
            throw std::runtime_error("Cannot acquire group");
        const auto before = Clock::now();
        try {
            consume(label, borrowed);
        } catch (...) {
            exchange.release();
            throw;
        }
        consumerUs += std::chrono::duration<double, std::micro>(Clock::now() - before).count();
        exchange.release();
    };
    auto advance = [&](double elapsed) {
        unsigned attempts = 0;
        do {
            std::uint64_t beforeSteps = 0;
            for (const auto &a : actors)
                beforeSteps += a->owner.sequence().ticks();
            const auto before = Clock::now();
            if (!group.update(elapsed, 2, terrain, surface, &world))
                throw std::runtime_error("Group update failed");
            const auto elapsedUs = std::chrono::duration<double, std::micro>(Clock::now() - before).count();
            if (updateCalls >= timings.size())
                throw std::runtime_error("Too many updates");
            timings[updateCalls] = elapsedUs;
            updateUs += elapsedUs;
            updateCalls++;
            std::uint64_t afterSteps = 0;
            for (const auto &a : actors)
                afterSteps += a->owner.sequence().ticks();
            if (afterSteps < beforeSteps || afterSteps - beforeSteps > 2)
                throw std::runtime_error("Group step budget exceeded");
            steps += afterSteps - beforeSteps;
            if (++attempts > 2000)
                throw std::runtime_error("Group debt did not drain");
        } while (!group.ready());
    };
    capture("start");
    advance(10.3);
    capture("fall");
    const double hitY = frame.heightAt(x, z);
    const physics::Hit hit{10.3, {x, hitY + .5, z}, {-.8, -.25, .6}, hitY, 2.};
    if (!actors[1]->owner.reimpulse(actors[1]->id, hit, 10.3))
        throw std::runtime_error("Lion reimpulse failed");
    capture("reimpact");
    advance(10.65);
    capture("moving");
    bool complete = false;
    for (unsigned i = 34; i <= 1100; i++) {
        advance(10.1 + double(i) / 60);
        complete = true;
        for (const auto &a : actors)
            if (!a->owner.sequence().complete())
                complete = false;
        if (complete)
            break;
    }
    if (!complete)
        throw std::runtime_error("Group did not complete within 1100 ticks");
    capture("end");
    timings.resize(updateCalls);
    std::sort(timings.begin(), timings.end());
    std::cout << "GROUP_CPU p95_us=" << timings[(95 * updateCalls + 99) / 100 - 1]
              << " max_us=" << timings.back() << " update_calls=" << updateCalls << " steps=" << steps
              << " update_us=" << updateUs << " consumer_us=" << consumerUs
              << " instance_bytes_lower_bound=" << 3 * sizeof(GroupSource) + sizeof(group) + sizeof(exchange)
              << '\n';
}
} // namespace wild::animation
