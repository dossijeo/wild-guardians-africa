#pragma once
#include "animal-sampler.h"
#include "animal-state.h"
#include "palette-exchange.h"
#include <cmath>
#include <string_view>

namespace wild::motion {
struct AnimalSource {
    std::string_view species;
    AnimalSampler *sampler;
};
inline bool validAnimalSources(const AnimalSource *sources, std::size_t sourceCount) noexcept {
    if (sourceCount && !sources)
        return false;
    auto known = [](std::string_view s) {
        return s == "warthog" || s == "lion" || s == "hyena" || s == "buffalo" || s == "rhino";
    };
    for (std::size_t i = 0; i < sourceCount; ++i) {
        if (!known(sources[i].species) || !sources[i].sampler ||
            sources[i].sampler->species() != sources[i].species)
            return false;
        for (std::size_t j = 0; j < i; ++j)
            if (sources[j].species == sources[i].species || sources[j].sampler == sources[i].sampler)
                return false;
    }
    return true;
}
// Sources must have passed validAnimalSources. The borrowed palette expires on
// the next sample. Dedicated samplers are for ordinary actors without hit history.
inline ActorPalette sampleAnimalRow(const CampaignAnimal &row, const AnimalSource *sources,
                                    std::size_t sourceCount, double elapsed, animation::Surface surface,
                                    void *context, const AnimalSampler **sampled = nullptr) noexcept {
    if (sampled)
        *sampled = nullptr;
    AnimalSampler *sampler = nullptr;
    for (std::size_t j = 0; j < sourceCount; ++j)
        if (sources[j].species == row.species) {
            sampler = sources[j].sampler;
            break;
        }
    if (!sampler || !sampler->sample(row.state, elapsed, surface, context))
        return {};
    auto palette = sampler->actorPalette();
    if (palette.id != row.state.id || !palette.data || !palette.count || !std::isfinite(palette.origin[0]) ||
        !std::isfinite(palette.origin[1]) || !std::isfinite(palette.origin[2]) ||
        palette.origin[0] != row.state.x || palette.origin[2] != row.state.z)
        return {};
    if (sampled)
        *sampled = sampler;
    return palette;
}
inline bool publishAnimals(PaletteExchange &exchange, std::uint64_t sequence, const CampaignAnimal *rows,
                           std::size_t count, const AnimalSource *sources, std::size_t sourceCount,
                           double elapsed, animation::Surface surface, void *context) noexcept {
    if (!std::isfinite(elapsed) || elapsed < 0 || (count && (!rows || !surface)) ||
        !validAnimalSources(sources, sourceCount))
        return false;
    // publishRows copies each borrowed palette and cancels on failure or duplicate id.
    return exchange.publishRows(sequence, count, [&](std::size_t i) noexcept -> ActorPalette {
        return sampleAnimalRow(rows[i], sources, sourceCount, elapsed, surface, context);
    });
}
} // namespace wild::motion
