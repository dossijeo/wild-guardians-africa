#pragma once
#include "animal-bank.h"
#include "live-animal.h"
#include "palette-batch.h"
#include "../world-frame.h"
#include <cmath>
#include <cstddef>
#include <limits>
#include <vector>

namespace wild::motion {
// Single render-thread owner. The returned pointers/views expire at the next prepare or clear.
class AnimalDraw {
    static constexpr std::size_t maxActors = 128, maxJoints = 80;
    PaletteBatch batch_{maxActors, maxActors * maxJoints, 0};
    std::vector<WorldActor> actors_;

  public:
    AnimalDraw() { actors_.reserve(maxActors); }
    bool prepare(AnimalBank &bank, const WorldFrame &frame, const std::vector<WorldActor> &source) {
        actors_ = source;
        batch_.reset();
        bank.poll();
        bool valid = !bank.failed();
        const auto *context = &frame;
        auto surface = [](void *context, double x, double z) -> double {
            return (*static_cast<const WorldFrame **>(context))
                ->heightAt(static_cast<float>(x), static_cast<float>(z));
        };
        for (auto &actor : actors_) {
            if (!actor.sampleId)
                continue;
            if (!std::isfinite(actor.x) || !std::isfinite(actor.z) || !std::isfinite(actor.yaw) ||
                !std::isfinite(actor.time) || actor.time < 0 || actor.model.empty() || actor.clip.empty() ||
                actor.motionId || !actor.bones.empty()) {
                valid = false;
                continue;
            }
            // Capacity overflow is a deliberate WGA fallback, never a partial palette.
            if (batch_.size() >= maxActors)
                continue;
            auto *sampler = bank.request(actor.model);
            if (!sampler) {
                if (bank.failed())
                    valid = false;
                continue;
            }
            if (!sampler->sampleAction(actor.sampleId, actionName(actor.clip), actor.time, actor.x, actor.z,
                                       actor.yaw, surface, &context)) {
                valid = false;
                continue;
            }
            const auto row = sampler->actorPalette();
            if (!row.data || row.id != actor.sampleId || !row.count) {
                valid = false;
                continue;
            }
            if (row.count > maxJoints || row.count > maxActors * maxJoints - batch_.used())
                continue;
            bool originOk = true;
            for (double v : row.origin)
                if (!std::isfinite(v) || std::abs(v) > std::numeric_limits<float>::max())
                    originOk = false;
            if (!originOk) {
                valid = false;
                continue;
            }
            const auto index = batch_.size();
            if (!batch_.appendPalette(row.id, row.origin, row.data, row.count)) {
                valid = false;
                continue;
            }
            actor.x = static_cast<float>(row.origin[0]);
            actor.y = static_cast<float>(row.origin[1]);
            actor.z = static_cast<float>(row.origin[2]);
            actor.yaw = 0;
            actor.motionId = row.id;
            actor.motionIndex = static_cast<std::uint32_t>(index);
            actor.clip.clear();
        }
        return valid && !bank.failed();
    }
    const std::vector<WorldActor> &actors() const noexcept { return actors_; }
    const PaletteBatch *batch() const noexcept { return batch_.size() ? &batch_ : nullptr; }
    void clear() noexcept {
        actors_.clear();
        batch_.reset();
    }
};
} // namespace wild::motion
