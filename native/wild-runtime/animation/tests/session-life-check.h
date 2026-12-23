#pragma once
#include "../../motion/impact-session.h"
#include "count-new.h"
#include <array>
#include <limits>
#include <memory>
#include <stdexcept>

namespace wild::animation {
inline void checkSessionLife(const MotionAsset &asset, const physics::ColliderAsset &colliders,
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
    auto d = std::make_unique<motion::ConfirmedImpact>(asset, colliders, recovery, samples);
    std::array<motion::ImpactSlot, 4> slots{{{asset.species, a.get()},
                                             {asset.species, b.get()},
                                             {asset.species, c.get()},
                                             {asset.species, d.get()}}};
    auto rejected = [&](const motion::ImpactSlot *values, std::size_t count) {
        try {
            motion::ImpactSession invalid(values, count);
        } catch (const std::invalid_argument &) {
            return true;
        }
        return false;
    };
    check(rejected(nullptr, 1), "null slot array accepted");
    auto bad = slots;
    bad[0].owner = nullptr;
    check(rejected(bad.data(), bad.size()), "null owner accepted");
    bad = slots;
    bad[1].owner = bad[0].owner;
    check(rejected(bad.data(), bad.size()), "duplicate owner accepted");
    bad = slots;
    bad[0].species = "not-a-species";
    check(rejected(bad.data(), bad.size()), "invalid species accepted");
    bad = slots;
    bad[0].species = asset.species == "lion" ? "warthog" : "lion";
    check(rejected(bad.data(), bad.size()), "owner species mismatch accepted");
    check(a->start(91, pose, hit, 0., hit.at), "active-owner fixture");
    check(rejected(slots.data(), slots.size()) && a->active(), "active owner accepted or stolen");
    a->release();
    const auto allocations = allocation_test::calls;
    {
        motion::ImpactSession session(slots.data(), slots.size());
        check(session.group().size() == 0 && !session.find(71), "session not empty");
        check(!session.start("not-a-species", 71, pose, hit, 0., hit.at) &&
                  !session.start(asset.species, 0, pose, hit, 0., hit.at) &&
                  !session.start(asset.species, 71, pose, hit, 0., std::numeric_limits<double>::quiet_NaN()),
              "invalid start accepted");
        check(session.start(asset.species, 71, pose, hit, 0., hit.at) && session.find(71), "first start");
        const auto *first = session.find(71);
        check(!session.start(asset.species, 71, pose, hit, 0., hit.at) && session.find(71) == first,
              "duplicate identity stole owner");
        check(session.start(asset.species, 72, pose, hit, 0., hit.at) &&
                  session.start(asset.species, 73, pose, hit, 0., hit.at) && session.group().size() == 3,
              "three owner capacity");
        check(!session.start(asset.species, 74, pose, hit, 0., hit.at) && !session.find(74) &&
                  session.find(71) == first && session.group().size() == 3,
              "capacity stole owner");
        check(session.release(72) && !session.find(72) &&
                  session.start(asset.species, 74, pose, hit, 0., hit.at) && session.find(74) &&
                  session.group().size() == 3,
              "released slot not reusable");
        check(!session.release(9999) && session.find(71) == first, "unknown release changed ownership");
        session.reset();
        check(session.group().size() == 0 && !a->active() && !b->active() && !c->active() && !d->active(),
              "reset retained owners");
        check(session.start(asset.species, 75, pose, hit, 0., hit.at), "post-reset start");
        check(!session.update(hit.at + .1, 60, {}, flat, nullptr), "missing terrain accepted");
        check(session.release(75) && !session.find(75) && session.group().size() == 0,
              "invalidated owner not removable");
        check(session.start(asset.species, 76, pose, hit, 0., hit.at) &&
                  session.update(hit.at + .05, 60, terrain, flat, nullptr),
              "reuse after error");
        // Destructor must release the still-attached owner.
    }
    check(!a->active() && !b->active() && !c->active() && !d->active(), "destructor retained owner");
    check(allocation_test::calls == allocations, "session operation allocated");
}
} // namespace wild::animation
