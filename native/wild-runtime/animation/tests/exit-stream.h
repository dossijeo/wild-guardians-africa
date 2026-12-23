#pragma once
#include "../../motion/scene-poses.h"
#include <array>
#include <cstdint>
#include <stdexcept>

namespace wild::animation {
// source is the completed, still-live pose produced by streamRoll's cycle.
template <class Consume>
void streamExit(const MotionAsset &asset, const SupportAsset &support, const motion::PoseView &source,
                Surface surface, void *context, Consume consume) {
    if (!surface)
        throw std::runtime_error("Exit stream needs terrain");
    motion::AnimalSampler targetSampler(asset, support), publisherSampler(asset, support);
    motion::AnimalSource targetSource{asset.species, &targetSampler};
    motion::AnimalSource publisherSource{asset.species, &publisherSampler};
    motion::ImpactGroup group;
    motion::PaletteExchange exchange(1, asset.rig.jointCount());
    motion::ExitBlend exit(asset);
    motion::CampaignAnimal row{};
    row.species = asset.species;
    row.state.id = 1;
    row.state.status = "entering";
    constexpr double since = 10.;
    if (!exit.start(row.state.id, source, since))
        throw std::runtime_error("Exit stream start failed");
    const std::array<double, 4> offsets{0., .15, .3, .3};
    const std::array<const char *, 4> labels{"enter", "half", "end", "ordinary"};
    const motion::ExitBlend *overrides[] = {&exit};
    for (std::size_t i = 0; i < offsets.size(); ++i) {
        const double elapsed = since + offsets[i];
        const double progress = offsets[i] / .3;
        row.state.x = source.root.v[0] + .3 * progress;
        row.state.z = source.root.v[2];
        row.state.heading = 1.65 * progress;
        if (i < 3) {
            const auto target = motion::sampleAnimalRow(row, &targetSource, 1, elapsed, surface, context);
            if (target.id != 1 || !target.data || target.count != asset.rig.jointCount() ||
                !exit.sample(1, targetSampler.launchPose(), elapsed) || exit.elapsed() != elapsed ||
                exit.actorPalette().id != 1 || exit.complete() != (i == 2))
                throw std::runtime_error("Exit stream sample failed");
        }
        const std::uint64_t sequence = static_cast<std::uint64_t>(i + 1);
        if (!motion::publishScenePoses(exchange, sequence, &row, 1, &publisherSource, 1, elapsed, group,
                                       surface, context, nullptr, 0, i < 3 ? overrides : nullptr,
                                       i < 3 ? 1 : 0))
            throw std::runtime_error("Exit stream publication failed");
        const auto borrowed = exchange.acquire();
        if (!borrowed.batch || borrowed.sequence != sequence || borrowed.batch->size() != 1 ||
            borrowed.batch->id(0) != 1 || borrowed.batch->count(0) != asset.rig.jointCount()) {
            exchange.release();
            throw std::runtime_error("Exit stream acquisition failed");
        }
        try {
            consume(labels[i], borrowed);
        } catch (...) {
            exchange.release();
            throw;
        }
        exchange.release();
    }
}
} // namespace wild::animation
