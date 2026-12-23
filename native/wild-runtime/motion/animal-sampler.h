#pragma once
#include "animal-playback.h"
#include "grounded-playback.h"
#include "actions-data.h"
#include "walk-data.h"
#include <cmath>
#include <stdexcept>
#include <vector>

namespace wild::motion {
// Single producer. Assets must outlive the sampler. Read the batch before sampling again.
class AnimalSampler {
    const animation::MotionAsset &asset_;
    const animation::SupportAsset &support_;
    std::vector<double> durations_;
    std::vector<Matrix> walkScratch_;
    animation::WalkCorrection lion_;
    PoseArena arena_;
    PaletteBatch batch_;

  public:
    AnimalSampler(const animation::MotionAsset &asset, const animation::SupportAsset &support)
        : asset_(asset), support_(support), durations_(asset.clipNames.size()),
          walkScratch_(asset.species == "lion" ? asset.rig.nodeCount() : 0),
          lion_{walkScratch_.data(), walkScratch_.size(), animation::lionSpine, nullptr},
          arena_(1, asset.rig.boneCount()), batch_(1, asset.rig.jointCount(), asset.rig.nodeCount()) {
        if (asset.clips.empty() || asset.species.empty() || asset.species != support.species ||
            support.jointCount != asset.rig.jointCount() || asset.clipNames.size() != asset.clips.size() ||
            asset.rest.size() != asset.rig.boneCount() ||
            (asset.species == "lion" && animation::lionSpine >= asset.rig.nodeCount()))
            throw std::invalid_argument("Incompatible animal asset");
        for (std::size_t i = 0; i < durations_.size(); i++) {
            for (std::size_t j = 0; j < i; j++)
                if (asset.clipNames[i] == asset.clipNames[j])
                    throw std::invalid_argument("Duplicate animal clip");
            durations_[i] = animation::actionDuration(asset.species, asset.clipNames[i]);
            if (!std::isfinite(durations_[i]) || durations_[i] <= 0)
                throw std::invalid_argument("Invalid action duration");
        }
    }
    AnimalSampler(const AnimalSampler &) = delete;
    AnimalSampler &operator=(const AnimalSampler &) = delete;
    AnimalSampler(AnimalSampler &&) = delete;
    AnimalSampler &operator=(AnimalSampler &&) = delete;
    bool sample(const AnimalState &animal, double elapsed, animation::Surface surface,
                void *context) noexcept {
        arena_.reset();
        batch_.reset();
        if (!surface || !std::isfinite(animal.x) || !std::isfinite(animal.z))
            return false;
        try {
            const double y = surface(context, animal.x, animal.z);
            Playback playback{};
            AnimalPose pose{};
            if (!std::isfinite(y) || !resolveAnimal(animal, elapsed, y, asset_, durations_.data(),
                                                    durations_.size(), playback, pose))
                return false;
            if (asset_.species == "lion" && pose.name == "Walking")
                playback.walk = &lion_;
            const animation::SupportAsset *supports[] = {&support_};
            return sampleGrounded(&playback, supports, 1, surface, context, arena_, batch_);
        } catch (...) {
            arena_.reset();
            batch_.reset();
            return false;
        }
    }
    const PaletteBatch &batch() const noexcept { return batch_; }
};
} // namespace wild::motion
