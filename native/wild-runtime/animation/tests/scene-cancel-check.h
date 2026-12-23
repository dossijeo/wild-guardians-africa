#pragma once
#include "../../motion/scene-poses.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <cstring>
#include <limits>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkSceneCancel(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                             const RecoveryClip &recovery, const SupportAsset &samples,
                             const SupportAsset &support, const motion::PoseView &pose,
                             const physics::Hit &hit, physics::TerrainView terrain) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto physical = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    motion::AnimalSampler sampler(asset, support);
    motion::AnimalSource source{asset.species, &sampler};
    motion::ImpactGroup group;
    motion::PaletteExchange exchange(3, 3 * asset.rig.jointCount());
    motion::PaletteExchange shortExchange(3, 3 * asset.rig.jointCount() - 1);
    std::array<motion::JointMatrix, 256> scratch{};
    std::array<motion::JointMatrix, 240> saved{};
    std::array<motion::CampaignAnimal, 2> rows{};
    for (std::size_t i = 0; i < rows.size(); ++i) {
        rows[i].species = asset.species;
        rows[i].state.id = 72 + i;
        rows[i].state.status = "entering";
        rows[i].state.x = pose.root.v[0] + double(i);
        rows[i].state.z = pose.root.v[2];
    }
    const auto allocations = allocation_test::calls;
    const double since = hit.at;
    check(physical->start(71, pose, hit, 0., since) && group.attach(*physical), "scene owner start");
    auto publish = [&](motion::PaletteExchange &e, std::uint64_t seq, const motion::CampaignAnimal *r,
                       std::size_t count, double time, std::size_t cap) {
        return motion::publishScenePoses(e, seq, r, count, &source, 1, time, group, flat, nullptr,
                                         scratch.data(), cap);
    };
    check(publish(exchange, 1, rows.data(), 2, since, scratch.size()), "valid scene publish");
    const auto held = exchange.acquire();
    check(held.sequence == 1 && held.batch && held.batch->size() == 3 && held.batch->used() <= saved.size() &&
              held.batch->id(0) == 72 && held.batch->id(1) == 73 && held.batch->id(2) == 71,
          "scene publication order");
    const auto used = held.batch->used();
    std::memcpy(saved.data(), held.batch->data(), used * sizeof(motion::JointMatrix));
    const auto origin0 = held.batch->origin(0), origin1 = held.batch->origin(1),
               origin2 = held.batch->origin(2);
    auto retained = [&] {
        return held.sequence == 1 && held.batch->size() == 3 && held.batch->used() == used &&
               held.batch->id(0) == 72 && held.batch->id(1) == 73 && held.batch->id(2) == 71 &&
               held.batch->origin(0) == origin0 && held.batch->origin(1) == origin1 &&
               held.batch->origin(2) == origin2 &&
               std::memcmp(saved.data(), held.batch->data(), used * sizeof(motion::JointMatrix)) == 0;
    };
    check(!publish(exchange, 2, rows.data(), 2, since + .01, scratch.size()) && retained(),
          "wrong time published");
    auto duplicate = rows;
    duplicate[1].state.id = 71;
    check(!publish(exchange, 2, duplicate.data(), 2, since, scratch.size()) && retained(),
          "duplicate id published");
    duplicate[1].state.id = 72;
    check(!publish(exchange, 2, duplicate.data(), 2, since, scratch.size()) && retained(),
          "duplicate ordinary id");
    check(!publish(exchange, 2, rows.data(), 2, since, asset.rig.jointCount() - 1) && retained(),
          "partial scratch published");
    check(
        !publish(exchange, 2, rows.data(), std::numeric_limits<std::size_t>::max(), since, scratch.size()) &&
            retained(),
        "count overflow");
    check(!publish(exchange, 2, rows.data(), 2, since, 0) && retained(), "short scratch published");
    check(!publish(exchange, 1, rows.data(), 2, since, scratch.size()) && retained(),
          "reused sequence published");
    check(physical->update(since + .1, 0, terrain, flat, nullptr) && physical->sequence().pending(),
          "debt setup");
    check(!publish(exchange, 2, rows.data(), 2, since + .1, scratch.size()) && retained(), "debt published");
    check(physical->update(since + .1, 60, terrain, flat, nullptr) && !physical->sequence().pending(),
          "drain");
    check(publish(shortExchange, 1, rows.data(), 1, since + .1, scratch.size()), "short exchange baseline");
    const auto shortHeld = shortExchange.acquire();
    check(shortHeld.sequence == 1 && shortHeld.batch && shortHeld.batch->size() == 2 &&
              shortHeld.batch->id(0) == 72 && shortHeld.batch->id(1) == 71,
          "short baseline rows");
    std::array<motion::JointMatrix, 160> shortSaved{};
    const auto shortUsed = shortHeld.batch->used();
    check(shortUsed <= shortSaved.size(), "short baseline capacity");
    std::memcpy(shortSaved.data(), shortHeld.batch->data(), shortUsed * sizeof(motion::JointMatrix));
    check(!publish(shortExchange, 2, rows.data(), 2, since + .1, scratch.size()) &&
              shortHeld.batch->size() == 2 && shortHeld.batch->id(0) == 72 && shortHeld.batch->id(1) == 71 &&
              shortHeld.batch->used() == shortUsed &&
              std::memcmp(shortSaved.data(), shortHeld.batch->data(),
                          shortUsed * sizeof(motion::JointMatrix)) == 0,
          "insufficient final row altered baseline");
    shortExchange.release();
    check(!shortExchange.acquire().batch, "failed short frame published");
    check(publish(exchange, 2, rows.data(), 2, since + .1, scratch.size()) && retained(),
          "valid retry failed");
    exchange.release();
    const auto retry = exchange.acquire();
    check(retry.sequence == 2 && retry.batch && retry.batch->size() == 3, "retry missing");
    exchange.release();
    check(group.detach(71) && group.ready(), "empty group not ready");
    check(publish(exchange, 3, nullptr, 0, since + .1, scratch.size()), "empty scene publication");
    const auto empty = exchange.acquire();
    check(empty.sequence == 3 && empty.batch && empty.batch->size() == 0, "empty scene missing");
    exchange.release();
    physical->release();
    check(allocation_test::calls == allocations, "scene cancellation allocated");
}
} // namespace wild::animation
