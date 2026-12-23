#pragma once
#include "animal-group.h"
#include "exit-blend.h"
#include "impact-group.h"
#include "palette-exchange.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <limits>

namespace wild::motion {
namespace scene_pose_detail {
inline bool publish(PaletteExchange &exchange, std::uint64_t seq, const CampaignAnimal *rows,
                    std::size_t count, const AnimalSource *sources, std::size_t sourceCount, double elapsed,
                    const ImpactGroup &group, animation::Surface surface, void *context, JointMatrix *scratch,
                    std::size_t capacity, const ExitBlend *const *ready, ExitBlend *const *staged,
                    std::size_t exitCount) noexcept {
    if (!seq || !std::isfinite(elapsed) || elapsed < 0 || (count && !rows) ||
        !validAnimalSources(sources, sourceCount) || !group.ready() ||
        count > std::numeric_limits<std::size_t>::max() - group.size() ||
        ((count || group.size()) && !surface) || (group.size() && (!scratch || !capacity)) ||
        (group.size() && group.at(0)->confirmedAt() != elapsed) ||
        count + group.size() > exchange.maxActors() || exitCount > 3 || (exitCount && !ready && !staged))
        return false;
    auto entry = [&](std::size_t i) noexcept -> const ExitBlend * { return staged ? staged[i] : ready[i]; };
    std::array<std::uint64_t, 3> ids{};
    for (std::size_t e = 0; e < exitCount; ++e) {
        const auto *exit = entry(e);
        if (!exit || (!staged && exit->elapsed() != elapsed))
            return false;
        const auto palette = exit->actorPalette();
        if (!palette.id || !palette.data || !palette.count)
            return false;
        if (staged) {
            const auto pending = exit->stagedPalette();
            if (pending.id || pending.data || pending.count)
                return false;
        }
        ids[e] = palette.id;
        for (std::size_t j = 0; j < e; ++j)
            if (ids[j] == ids[e])
                return false;
        std::size_t matches = 0;
        for (std::size_t i = 0; i < count; ++i)
            if (rows[i].state.id == ids[e]) {
                if (rows[i].species != exit->species())
                    return false;
                ++matches;
            }
        if (matches != 1)
            return false;
    }
    std::array<bool, 3> prepared{};
    const bool success =
        exchange.publishRows(seq, count + group.size(), [&](std::size_t i) noexcept -> ActorPalette {
            if (i < count) {
                const AnimalSampler *sampler = nullptr;
                const auto ordinary =
                    sampleAnimalRow(rows[i], sources, sourceCount, elapsed, surface, context, &sampler);
                if (!ordinary.id || !ordinary.data || !ordinary.count)
                    return {};
                for (std::size_t e = 0; e < exitCount; ++e)
                    if (ids[e] == ordinary.id) {
                        ActorPalette result{};
                        if (staged) {
                            if (!sampler || !staged[e]->stage(ordinary.id, sampler->launchPose(), elapsed))
                                return {};
                            prepared[e] = true;
                            result = staged[e]->stagedPalette();
                        } else
                            result = ready[e]->actorPalette();
                        if (result.id != ordinary.id || !result.data || result.count != ordinary.count)
                            return {};
                        return result;
                    }
                return ordinary;
            }
            const auto *owner = group.at(i - count);
            return owner ? owner->sequence().project(surface, context, scratch, capacity) : ActorPalette{};
        });
    if (staged)
        for (std::size_t e = 0; e < exitCount; ++e)
            if (prepared[e]) {
                if (success)
                    staged[e]->commit();
                else
                    staged[e]->cancel();
            }
    return success;
}
} // namespace scene_pose_detail
inline bool publishScenePoses(PaletteExchange &exchange, std::uint64_t seq, const CampaignAnimal *rows,
                              std::size_t count, const AnimalSource *sources, std::size_t sourceCount,
                              double elapsed, const ImpactGroup &group, animation::Surface surface,
                              void *context, JointMatrix *scratch, std::size_t capacity,
                              const ExitBlend *const *exits = nullptr, std::size_t exitCount = 0) noexcept {
    return scene_pose_detail::publish(exchange, seq, rows, count, sources, sourceCount, elapsed, group,
                                      surface, context, scratch, capacity, exits, nullptr, exitCount);
}
// Producer only. The reader receives a copy and never touches pending state.
// Commit each exit only after all rows and the frame have been accepted.
inline bool sampleAndPublishScenePoses(PaletteExchange &exchange, std::uint64_t seq,
                                       const CampaignAnimal *rows, std::size_t count,
                                       const AnimalSource *sources, std::size_t sourceCount, double elapsed,
                                       const ImpactGroup &group, animation::Surface surface, void *context,
                                       JointMatrix *scratch, std::size_t capacity, ExitBlend *const *exits,
                                       std::size_t exitCount) noexcept {
    return scene_pose_detail::publish(exchange, seq, rows, count, sources, sourceCount, elapsed, group,
                                      surface, context, scratch, capacity, nullptr, exits, exitCount);
}
} // namespace wild::motion
