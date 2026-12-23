#pragma once
#include "../../motion/scene-poses.h"
#include "../../motion/exit-blend.h"
#include "count-new.h"
#include <limits>
#include <array>
#include <cstring>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkSceneExit(const MotionAsset &asset, const SupportAsset &support,
                           const motion::PoseView &pose) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    motion::AnimalSampler sampler(asset, support), reference(asset, support);
    motion::AnimalSource source{asset.species, &sampler};
    motion::ImpactGroup group;
    motion::PaletteExchange exchange(3, 3 * asset.rig.jointCount());
    auto first = std::make_unique<motion::ExitBlend>(asset);
    auto third = std::make_unique<motion::ExitBlend>(asset);
    auto missing = std::make_unique<motion::ExitBlend>(asset);
    auto late = std::make_unique<motion::ExitBlend>(asset);
    std::array<motion::CampaignAnimal, 3> rows{};
    for (std::size_t i = 0; i < rows.size(); ++i) {
        rows[i].species = asset.species;
        rows[i].state.id = 71 + i;
        rows[i].state.status = "entering";
        rows[i].state.x = pose.root.v[0] + double(i);
        rows[i].state.z = pose.root.v[2];
    }
    std::array<motion::JointMatrix, 256> scratch{};
    std::array<motion::JointMatrix, 240> saved{};
    const auto allocations = allocation_test::calls;
    constexpr double since = 10., elapsed = 10.1;
    check(first->start(71, pose, since) && third->start(73, pose, since) && missing->start(99, pose, since) &&
              late->start(71, pose, since),
          "exit starts");
    check(first->sample(71, pose, elapsed) && third->sample(73, pose, elapsed) &&
              missing->sample(99, pose, elapsed) && late->sample(71, pose, elapsed + .01),
          "exit samples");
    const std::array<const motion::ExitBlend *, 2> reverse{third.get(), first.get()};
    auto publish = [&](std::uint64_t seq, const motion::CampaignAnimal *r, std::size_t count,
                       const motion::ExitBlend *const *e, std::size_t n) {
        return motion::publishScenePoses(exchange, seq, r, count, &source, 1, elapsed, group, flat, nullptr,
                                         scratch.data(), scratch.size(), e, n);
    };
    check(publish(1, rows.data(), rows.size(), reverse.data(), reverse.size()), "valid exits publish");
    const auto held = exchange.acquire();
    check(held.sequence == 1 && held.batch && held.batch->size() == 3 && held.batch->used() <= saved.size(),
          "exit batch size");
    const auto used = held.batch->used();
    std::memcpy(saved.data(), held.batch->data(), used * sizeof(motion::JointMatrix));
    std::array<std::array<double, 3>, 3> origins{};
    for (std::size_t i = 0; i < 3; ++i) {
        check(held.batch->id(i) == rows[i].state.id, "exit row order");
        origins[i] = held.batch->origin(i);
    }
    auto matches = [&](std::size_t index, const motion::ActorPalette &p) {
        return p.data && p.id == held.batch->id(index) && p.count == held.batch->count(index) &&
               p.origin == held.batch->origin(index) &&
               std::memcmp(p.data, held.batch->data() + held.batch->offset(index),
                           p.count * sizeof(motion::JointMatrix)) == 0;
    };
    check(matches(0, first->actorPalette()) && matches(2, third->actorPalette()),
          "reversed exit association");
    check(reference.sample(rows[1].state, elapsed, flat, nullptr) && matches(1, reference.actorPalette()),
          "ordinary row was replaced");
    auto retained = [&] {
        if (held.batch->used() != used || held.batch->size() != 3 ||
            std::memcmp(saved.data(), held.batch->data(), used * sizeof(motion::JointMatrix)) != 0)
            return false;
        for (std::size_t i = 0; i < 3; ++i)
            if (held.batch->id(i) != 71 + i || held.batch->origin(i) != origins[i])
                return false;
        return true;
    };
    const std::array<const motion::ExitBlend *, 2> duplicate{first.get(), first.get()};
    const std::array<const motion::ExitBlend *, 1> unknown{missing.get()}, wrongTime{late.get()},
        nullExit{nullptr};
    const std::array<const motion::ExitBlend *, 4> excessive{first.get(), third.get(), missing.get(),
                                                             late.get()};
    check(!publish(2, rows.data(), rows.size(), duplicate.data(), duplicate.size()) && retained(),
          "duplicate exit published");
    check(!publish(2, rows.data(), rows.size(), unknown.data(), unknown.size()) && retained(),
          "unmatched exit published");
    check(!publish(2, rows.data(), rows.size(), wrongTime.data(), wrongTime.size()) && retained(),
          "wrong time exit published");
    check(!publish(2, rows.data(), rows.size(), nullExit.data(), nullExit.size()) && retained(),
          "null exit published");
    check(!publish(2, rows.data(), rows.size(), excessive.data(), excessive.size()) && retained(),
          "too many exits published");
    check(!publish(2, rows.data(), rows.size(), nullptr, 1) && retained(), "missing exit array published");
    check(!publish(2, rows.data(), exchange.maxActors() + 1, reverse.data(), reverse.size()) && retained(),
          "count beyond exchange capacity accepted");
    auto invalidRows = rows;
    invalidRows[2].state.x = std::numeric_limits<double>::quiet_NaN();
    check(!publish(2, invalidRows.data(), invalidRows.size(), reverse.data(), reverse.size()) && retained(),
          "exit hid invalid ordinary row");
    auto duplicateRows = rows;
    duplicateRows[2].state.id = 71;
    check(!publish(2, duplicateRows.data(), duplicateRows.size(), reverse.data(), reverse.size()) &&
              retained(),
          "duplicate row id published");
    auto speciesMismatch = rows;
    speciesMismatch[0].species = asset.species == "lion" ? "warthog" : "lion";
    check(!publish(2, speciesMismatch.data(), speciesMismatch.size(), reverse.data(), reverse.size()) &&
              retained(),
          "species mismatch published");
    check(publish(2, rows.data(), rows.size(), reverse.data(), reverse.size()) && retained(),
          "valid retry failed");
    exchange.release();
    const auto retry = exchange.acquire();
    check(retry.sequence == 2 && retry.batch && retry.batch->size() == 3, "retry missing");
    exchange.release();
    check(first->actorPalette().id == 71 && third->actorPalette().id == 73 && !first->complete() &&
              !third->complete(),
          "publishing changed exit state");
    check(allocation_test::calls == allocations, "exit publication allocated");
}
} // namespace wild::animation
