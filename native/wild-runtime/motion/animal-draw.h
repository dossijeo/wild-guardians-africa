#pragma once
#include "animal-bank.h"
#include "live-animal.h"
#include "palette-batch.h"
#include "sample-rows.h"
#include "../world-frame.h"
#include <cmath>
#include <cstddef>
#include <limits>
#include <vector>

namespace wild::motion {
// Single render-thread owner; batch and rows are borrowed until next prepare/clear.
class AnimalDraw {
    static constexpr std::size_t maxActors = 128, maxJoints = 80;
    PaletteBatch batch_{maxActors, maxActors * maxJoints, 0};
    SampleRows rows_{};

  public:
    AnimalDraw() = default;
    AnimalDraw(const AnimalDraw &) = delete;
    AnimalDraw &operator=(const AnimalDraw &) = delete;
    AnimalDraw(AnimalDraw &&) = delete;
    AnimalDraw &operator=(AnimalDraw &&) = delete;
    bool prepare(AnimalBank &bank, const WorldFrame &frame, const std::vector<WorldActor> &source) {
        clear();
        bank.poll();
        auto fail = [&]() noexcept {
            clear();
            return false;
        };
        const auto *context = &frame;
        auto surface = [](void *context, double x, double z) -> double {
            return (*static_cast<const WorldFrame **>(context))
                ->heightAt(static_cast<float>(x), static_cast<float>(z));
        };
        for (std::size_t i = 0; i < source.size(); ++i) {
            const auto &actor = source[i];
            if (!actor.sampleId)
                continue;
            if (!std::isfinite(actor.x) || !std::isfinite(actor.z) || !std::isfinite(actor.yaw) ||
                !std::isfinite(actor.time) || actor.time < 0 || actor.model.empty() || actor.clip.empty() ||
                actor.motionId || !actor.bones.empty())
                return fail();
            // Pending assets and capacity leave this actor on its existing WGA clip.
            if (batch_.size() >= maxActors)
                continue;
            auto *sampler = bank.request(actor.model);
            if (!sampler)
                continue;
            if (!sampler->sampleAction(actor.sampleId, actionName(actor.clip), actor.time, actor.x, actor.z,
                                       actor.yaw, surface, &context))
                return fail();
            const auto row = sampler->actorPalette();
            if (!row.data || row.id != actor.sampleId || !row.count)
                return fail();
            if (row.count > maxJoints || row.count > maxActors * maxJoints - batch_.used())
                continue;
            for (double v : row.origin)
                if (!std::isfinite(v) || std::abs(v) > std::numeric_limits<float>::max())
                    return fail();
            if (!batch_.appendPalette(row.id, row.origin, row.data, row.count) || !rows_.add(i, batch_))
                return fail();
        }
        // File failures leave the other species usable. A broken association invalidates the batch.
        if (batch_.size() && !rows_.valid(source))
            return fail();
        return !bank.failed();
    }
    const PaletteBatch *batch() const noexcept { return batch_.size() ? &batch_ : nullptr; }
    const SampleRows *rows() const noexcept { return batch_.size() ? &rows_ : nullptr; }
    void clear() noexcept {
        rows_.clear();
        batch_.reset();
    }
};
} // namespace wild::motion
