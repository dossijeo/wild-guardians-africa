#pragma once
#include "../../motion/impact-group.h"
#include "../../motion/impact-publish.h"
#include "count-new.h"
#include <array>
#include <cmath>
#include <cstring>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkImpactPublish(const MotionAsset &asset, const physics::ColliderAsset &colliders,
                               const RecoveryClip &recovery, const SupportAsset &samples,
                               const motion::PoseView &pose, const physics::Hit &hit,
                               physics::TerrainView terrain) {
    auto check = [](bool v, const char *why) {
        if (!v)
            throw std::runtime_error(why);
    };
    auto flat = [](void *, double, double) -> double { return 0.; };
    auto a = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    auto b = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    auto c = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    motion::ImpactGroup group;
    motion::PaletteExchange exchange(3, 3 * asset.rig.jointCount());
    std::array<motion::JointMatrix, 256> scratch{};
    std::array<motion::JointMatrix, 240> heldCopy{};
    const auto allocations = allocation_test::calls;
    const double since = hit.at;
    auto h1 = hit, h2 = hit, h3 = hit;
    h1.direction = {1., .2, 0.};
    h2.direction = {0., .2, 1.};
    h3.direction = {-.6, .2, -.8};
    check(a->start(71, pose, h1, 0., since) && b->start(72, pose, h2, 0., since) &&
              c->start(73, pose, h3, 0., since),
          "owners start");
    check(group.attach(*a) && group.attach(*b) && group.attach(*c) && group.size() == 3 &&
              group.at(0) == a.get() && group.at(1) == b.get() && group.at(2) == c.get() && !group.at(3) &&
              !group.attach(*a) && group.ready(),
          "owner group");
    const double t = since + .1;
    check(a->update(t, 0, terrain, flat, nullptr) && a->sequence().pending() && !group.ready(), "debt setup");
    check(!motion::publishImpacts(exchange, 1, group, flat, nullptr, scratch.data(), scratch.size()),
          "published with debt");
    check(group.update(t, 60, terrain, flat, nullptr) && group.ready(), "group debt drain");
    check(!motion::publishImpacts(exchange, 1, group, flat, nullptr, scratch.data(), 0),
          "short scratch accepted");
    check(motion::publishImpacts(exchange, 1, group, flat, nullptr, scratch.data(), scratch.size()),
          "first publish failed");
    check(!motion::publishImpacts(exchange, 2, group, flat, nullptr, scratch.data(),
                                  asset.rig.jointCount() - 1),
          "Incomplete projection published");
    const auto held = exchange.acquire();
    check(held.sequence == 1 && held.batch && held.batch->size() == 3 &&
              held.batch->used() <= heldCopy.size(),
          "three published rows missing");
    const auto heldUsed = held.batch->used();
    std::memcpy(heldCopy.data(), held.batch->data(), heldUsed * sizeof(motion::JointMatrix));
    std::array<std::array<double, 3>, 3> heldOrigins{};
    for (std::size_t i = 0; i < 3; ++i) {
        check(held.batch->id(i) == 71 + i && held.batch->count(i) == asset.rig.jointCount(),
              "id or joint count mismatch");
        heldOrigins[i] = held.batch->origin(i);
        const auto *owner = group.at(i);
        const auto raw = owner->sequence().actorPalette();
        check(raw.data && raw.id == held.batch->id(i) && raw.count == held.batch->count(i),
              "source mismatch");
        for (std::size_t j = 0; j < raw.count; ++j)
            for (int k = 0; k < 16; ++k) {
                const bool pos = k >= 12 && k <= 14;
                const double x = raw.data[j].v[k] + (pos ? raw.origin[k - 12] : 0.);
                const double y =
                    held.batch->data()[held.batch->offset(i) + j].v[k] + (pos ? heldOrigins[i][k - 12] : 0.);
                check(std::isfinite(x) && std::isfinite(y) && std::abs(x - y) < 1e-4,
                      "projection changed world matrix");
            }
    }
    auto next = hit;
    next.at = t;
    next.direction = {.6, .2, -.8};
    const auto previous = a->sequence().actorPalette();
    std::array<motion::JointMatrix, 80> before{};
    check(previous.data && previous.count <= before.size(), "reimpulse source");
    const auto n = previous.count;
    const auto previousOrigin = previous.origin;
    std::memcpy(before.data(), previous.data, n * sizeof(motion::JointMatrix));
    check(a->reimpulse(71, next, t), "reimpulse rejected");
    const auto after = a->sequence().actorPalette();
    check(after.data && after.count == n, "reimpulse palette missing");
    for (std::size_t j = 0; j < n; ++j)
        for (int k = 0; k < 16; ++k) {
            const bool pos = k >= 12 && k <= 14;
            const double x = before[j].v[k] + (pos ? previousOrigin[k - 12] : 0.);
            const double y = after.data[j].v[k] + (pos ? after.origin[k - 12] : 0.);
            check(std::abs(x - y) < 1e-5, "reimpulse world discontinuity");
        }
    check(group.update(t + .05, 6, terrain, flat, nullptr) && !group.ready(),
          "Published before all nine ticks");
    check(group.update(t + .05, 3, terrain, flat, nullptr) &&
              motion::publishImpacts(exchange, 2, group, flat, nullptr, scratch.data(), scratch.size()),
          "publish blocked by held reader");
    check(held.batch->used() == heldUsed &&
              std::memcmp(held.batch->data(), heldCopy.data(), heldUsed * sizeof(motion::JointMatrix)) == 0,
          "held palette overwritten");
    for (std::size_t i = 0; i < 3; ++i)
        check(held.batch->id(i) == 71 + i && held.batch->origin(i) == heldOrigins[i], "held row changed");
    check(group.detach(71) && group.detach(72) && group.detach(73) && group.size() == 0 && group.ready() &&
              a->active() && b->active() && c->active(),
          "detach altered owners");
    check(motion::publishImpacts(exchange, 3, group, flat, nullptr, scratch.data(), scratch.size()),
          "empty publish blocked");
    exchange.release();
    const auto empty = exchange.acquire();
    check(empty.sequence == 3 && empty.batch && empty.batch->size() == 0, "empty frame missing");
    exchange.release();
    a->release();
    b->release();
    c->release();
    check(allocation_test::calls == allocations, "publication path allocated");
}
} // namespace wild::animation
