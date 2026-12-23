#pragma once
#include "../../motion/scene-poses.h"
#include "../../motion/exit-blend.h"
#include "count-new.h"
#include <array>
#include <cstring>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkExitTransaction(const MotionAsset &asset, const SupportAsset &support,
                                 const motion::PoseView &pose) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    struct Counter {
        std::size_t visits = 0;
    } counter;
    auto flat = [](void *ctx, double, double) -> double {
        ++static_cast<Counter *>(ctx)->visits;
        return 0.;
    };
    motion::AnimalSampler sampler(asset, support), reference(asset, support);
    motion::AnimalSource source{asset.species, &sampler};
    motion::ImpactGroup group;
    motion::PaletteExchange exchange(3, 3 * asset.rig.jointCount());
    auto first = std::make_unique<motion::ExitBlend>(asset);
    auto second = std::make_unique<motion::ExitBlend>(asset);
    std::array<motion::CampaignAnimal, 3> rows{};
    for (std::size_t i = 0; i < rows.size(); ++i) {
        rows[i].species = asset.species;
        rows[i].state.id = 71 + i;
        rows[i].state.status = "entering";
        rows[i].state.x = pose.root.v[0] + double(i);
        rows[i].state.z = pose.root.v[2];
    }
    std::array<motion::JointMatrix, 256> scratch{};
    std::array<motion::JointMatrix, 240> savedBatch{};
    std::array<motion::JointMatrix, 80> savedFirst{}, savedSecond{}, staged{};
    const auto allocations = allocation_test::calls;
    constexpr double since = 10., elapsed = 10.1;
    check(first->start(71, pose, since) && second->start(72, pose, since), "exit starts");
    const auto p1 = first->actorPalette(), p2 = second->actorPalette();
    check(p1.data && p2.data && p1.count <= savedFirst.size() && p2.count <= savedSecond.size(),
          "exit baseline");
    const auto count1 = p1.count, count2 = p2.count;
    const auto origin1 = p1.origin, origin2 = p2.origin;
    std::memcpy(savedFirst.data(), p1.data, count1 * sizeof(motion::JointMatrix));
    std::memcpy(savedSecond.data(), p2.data, count2 * sizeof(motion::JointMatrix));
    auto unchanged = [&] {
        const auto a = first->actorPalette(), b = second->actorPalette();
        return a.data && b.data && a.count == count1 && b.count == count2 && a.origin == origin1 &&
               b.origin == origin2 && first->elapsed() == since && second->elapsed() == since &&
               !first->complete() && !second->complete() &&
               std::memcmp(a.data, savedFirst.data(), count1 * sizeof(motion::JointMatrix)) == 0 &&
               std::memcmp(b.data, savedSecond.data(), count2 * sizeof(motion::JointMatrix)) == 0;
    };
    check(first->stage(71, pose, elapsed), "first stage");
    auto candidate = first->stagedPalette();
    check(candidate.data && candidate.count <= staged.size(), "staged pose missing");
    const auto stagedCount = candidate.count;
    const auto stagedOrigin = candidate.origin;
    std::memcpy(staged.data(), candidate.data, candidate.count * sizeof(motion::JointMatrix));
    check(!first->stage(71, pose, elapsed) && unchanged(),
          "duplicate stage accepted or changed published pose");
    candidate = first->stagedPalette();
    check(candidate.data && candidate.count == stagedCount && candidate.origin == stagedOrigin &&
              std::memcmp(candidate.data, staged.data(), stagedCount * sizeof(motion::JointMatrix)) == 0,
          "duplicate stage lost staged pose");
    motion::ExitBlend *pending[] = {first.get()};
    check(!motion::sampleAndPublishScenePoses(exchange, 1, rows.data(), rows.size(), &source, 1, elapsed,
                                              group, flat, &counter, scratch.data(), scratch.size(), pending,
                                              1) &&
              first->stagedPalette().data == candidate.data && unchanged(),
          "publisher stole an existing stage");
    first->cancel();
    check(!first->stagedPalette().data && unchanged(), "cancel changed published exit");
    check(motion::publishScenePoses(exchange, 1, rows.data(), rows.size(), &source, 1, elapsed, group, flat,
                                    &counter, scratch.data(), scratch.size()),
          "baseline publish");
    const auto held = exchange.acquire();
    check(held.sequence == 1 && held.batch && held.batch->size() == 3 &&
              held.batch->used() <= savedBatch.size(),
          "baseline batch");
    const auto used = held.batch->used();
    std::memcpy(savedBatch.data(), held.batch->data(), used * sizeof(motion::JointMatrix));
    auto failed = rows;
    failed[2].state.status = "";
    std::array<motion::ExitBlend *, 2> exits{first.get(), second.get()};
    check(!motion::sampleAndPublishScenePoses(exchange, 2, failed.data(), failed.size(), &source, 1, elapsed,
                                              group, flat, &counter, scratch.data(), scratch.size(),
                                              exits.data(), exits.size()) &&
              unchanged() && !first->stagedPalette().data && !second->stagedPalette().data &&
              held.batch->used() == used &&
              std::memcmp(savedBatch.data(), held.batch->data(), used * sizeof(motion::JointMatrix)) == 0,
          "failed later row did not cancel transaction");
    counter.visits = 0;
    for (const auto &row : rows)
        check(reference.sample(row.state, elapsed, flat, &counter), "reference ordinary sample");
    const auto referenceVisits = counter.visits;
    counter.visits = 0;
    check(motion::sampleAndPublishScenePoses(exchange, 2, rows.data(), rows.size(), &source, 1, elapsed,
                                             group, flat, &counter, scratch.data(), scratch.size(),
                                             exits.data(), exits.size()),
          "transaction retry failed");
    check(referenceVisits > 0 && counter.visits == referenceVisits,
          "surface visits differ from one sample per row");
    check(first->elapsed() == elapsed && second->elapsed() == elapsed && !first->stagedPalette().data &&
              !second->stagedPalette().data && held.batch->used() == used &&
              std::memcmp(savedBatch.data(), held.batch->data(), used * sizeof(motion::JointMatrix)) == 0,
          "commit or held batch changed unexpectedly");
    exchange.release();
    const auto final = exchange.acquire();
    check(final.sequence == 2 && final.batch && final.batch->size() == 3 && final.batch->id(0) == 71 &&
              final.batch->id(1) == 72 && final.batch->id(2) == 73,
          "committed publication missing");
    for (std::size_t i = 0; i < 2; ++i) {
        const auto p = exits[i]->actorPalette();
        check(p.data && p.id == final.batch->id(i) && p.count == final.batch->count(i) &&
                  p.origin == final.batch->origin(i) &&
                  std::memcmp(p.data, final.batch->data() + final.batch->offset(i),
                              p.count * sizeof(motion::JointMatrix)) == 0,
              "published exit differs from commit");
    }
    exchange.release();
    check(allocation_test::calls == allocations, "exit transaction allocated");
}
} // namespace wild::animation
