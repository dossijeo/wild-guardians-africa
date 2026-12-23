#pragma once
#include "../../motion/animal-sampler.h"
#include "../../motion/palette-exchange.h"
#include <stdexcept>

namespace wild::animation {
// Call from checkSupport after WGS1 is loaded, once for each real species.
inline void checkAnimalPaletteTransfer(const MotionAsset &asset, const SupportAsset &data,
                                       const std::size_t &newCalls) {
    auto require = [](bool ok, const char *why) {
        if (!ok)
            throw std::runtime_error(why);
    };
    motion::AnimalSampler sampler(asset, data);
    motion::PaletteExchange exchange(1, asset.rig.jointCount());
    const auto before = newCalls;
    auto empty = sampler.actorPalette();
    require(empty.id == 0 && !empty.data && empty.count == 0, "initial actorPalette");
    motion::AnimalState animal{};
    animal.id = 41;
    animal.status = "entering";
    animal.x = 2;
    animal.z = 3;
    auto surface = [](void *, double, double) -> double { return 0; };
    require(sampler.sample(animal, 0, surface, nullptr), "first sampler pose");
    auto first = sampler.actorPalette();
    require(first.id == 41 && first.data == sampler.batch().data() && first.count == asset.rig.jointCount(),
            "first borrowed palette");
    require(exchange.publish(1, &first, 1), "first publication");
    auto held = exchange.acquire();
    require(held.sequence == 1 && held.batch && held.batch->id(0) == 41, "first acquisition");
    const auto *heldData = held.batch->data();
    const auto heldOrigin = held.batch->origin(0);
    const float sentinel = heldData[0].v[0];
    animal.id = 42;
    require(sampler.sample(animal, .1, surface, nullptr), "second sampler pose");
    auto second = sampler.actorPalette();
    require(second.id == 42 && second.data == sampler.batch().data(), "new actor identity");
    require(exchange.publish(2, &second, 1), "second publication");
    require(sampler.sample(animal, .2, surface, nullptr), "third sampler pose");
    auto third = sampler.actorPalette();
    require(exchange.publish(3, &third, 1), "replacement publication");
    require(!exchange.acquire().batch, "nested acquire rejected");
    require(held.batch->id(0) == 41 && held.batch->data() == heldData && heldData[0].v[0] == sentinel &&
                held.batch->origin(0) == heldOrigin,
            "held frame stable");
    exchange.release();
    auto newest = exchange.acquire();
    require(newest.sequence == 3 && newest.batch && newest.batch->id(0) == 42, "slow reader receives latest");
    exchange.release();
    require(!sampler.sample(animal, .3, nullptr, nullptr), "sample failure");
    empty = sampler.actorPalette();
    require(empty.id == 0 && !empty.data && empty.count == 0, "failure invalidates palette");
    animal.id = 43;
    require(sampler.sample(animal, .4, surface, nullptr), "sample after failure");
    auto retry = sampler.actorPalette();
    require(retry.id == 43 && retry.data, "retry identity");
    require(exchange.publish(4, &retry, 1), "retry publication");
    const auto last = exchange.acquire();
    require(last.sequence == 4 && last.batch && last.batch->id(0) == 43, "retry acquisition");
    exchange.release();
    require(newCalls == before, "animal palette allocation");
}
} // namespace wild::animation
