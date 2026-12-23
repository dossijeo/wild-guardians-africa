#pragma once
#include "animal-playback.h"
#include "grounded-playback.h"
#include "impact-pose.h"
#include "impact-data.h"
#include "actions-data.h"
#include "walk-data.h"
#include <cmath>
#include <algorithm>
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
    ImpactPose impact_;

  public:
    AnimalSampler(const animation::MotionAsset &asset, const animation::SupportAsset &support)
        : asset_(asset), support_(support), durations_(asset.clipNames.size()),
          walkScratch_(asset.species == "lion" ? asset.rig.nodeCount() : 0),
          lion_{walkScratch_.data(), walkScratch_.size(), animation::lionSpine, nullptr},
          arena_(1, asset.rig.boneCount()), batch_(1, asset.rig.jointCount(), asset.rig.nodeCount()),
          impact_(asset) {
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
    bool sample(const AnimalState &animal, double elapsed, animation::Surface surface, void *context,
                const physics::Hit *hit = nullptr, double radius = .7,
                std::optional<double> key = {}) noexcept {
        arena_.reset();
        batch_.reset();
        if (!surface || !std::isfinite(animal.x) || !std::isfinite(animal.z))
            return false;
        auto fail = [&]() noexcept {
            arena_.reset();
            batch_.reset();
            return false;
        };
        physics::Response reaction{};
        const auto status =
            hit ? physics::impactResponse(*hit, physics::impactProfile(asset_.species), elapsed, animal.x,
                                          animal.z, animal.heading, radius, reaction)
                : physics::ImpactResult::Inactive;
        if (status == physics::ImpactResult::Invalid || (key && !std::isfinite(*key)))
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
            const auto *local = playback.walk ? walkScratch_.data() : nullptr;
            if (status != physics::ImpactResult::Active) {
                const animation::SupportAsset *supports[] = {&support_};
                if (!sampleGrounded(&playback, supports, 1, surface, context, arena_, batch_) ||
                    !impact_.prepare(animal.id, arena_.view(animal.id), local, animation::lionSpine, nullptr,
                                     0))
                    return fail();
            } else {
                // The authored pose supplies the ground lift. Only the reacted pose samples the terrain.
                if (!samplePlayback(&playback, 1, arena_, batch_))
                    return fail();
                animation::Lift lift{};
                if (!animation::measureLift(support_, batch_.data(), batch_.used(), batch_.origin(0), nullptr,
                                            nullptr, lift, animation::LiftPass::Ground))
                    return fail();
                auto base = arena_.view(animal.id);
                base.model.v[1] = lift.ground;
                if (!impact_.prepare(animal.id, base, local, animation::lionSpine, &reaction,
                                     key.value_or(hit->at)))
                    return fail();
                batch_.reset();
                if (!batch_.append(animal.id, asset_.rig, impact_.view()) ||
                    !animation::measureLift(support_, batch_.data(), batch_.used(), batch_.origin(0), surface,
                                            context, lift, animation::LiftPass::Feet) ||
                    !batch_.elevate(0, lift.terrain))
                    return fail();
            }
            impact_.commit();
            return true;
        } catch (...) {
            return fail();
        }
    }
    // Ordinary action with already resolved canonical time. Does not touch impact history.
    bool sampleAction(std::uint64_t id, std::string_view name, double time, double x, double z,
                      double heading, animation::Surface surface, void *context) noexcept {
        arena_.reset();
        batch_.reset();
        if (!id || name.empty() || !surface || !std::isfinite(time) || time < 0 || !std::isfinite(x) ||
            !std::isfinite(z) || !std::isfinite(heading))
            return false;
        std::size_t index = asset_.clipNames.size();
        for (std::size_t i = 0; i < asset_.clipNames.size(); ++i)
            if (asset_.clipNames[i] == name) {
                index = i;
                break;
            }
        if (index == asset_.clipNames.size())
            return false;
        const double duration = durations_[index];
        // The campaign stores the resolved time in a float. Permit only its rounded endpoint.
        if (time > duration) {
            if (time != static_cast<double>(static_cast<float>(duration)))
                return false;
            time = duration;
        }
        try {
            const double y = surface(context, x, z);
            AnimalState state{};
            state.id = id;
            state.x = x;
            state.z = z;
            state.heading = heading;
            Transform root{};
            if (!std::isfinite(y) || !placeAnimal(state, y, root))
                return false;
            Playback playback{};
            playback.id = id;
            playback.asset = &asset_;
            playback.clip = index;
            playback.time = time;
            playback.root = root;
            playback.model = Transform{};
            if (asset_.species == "lion" && name == "Walking")
                playback.walk = &lion_;
            const animation::SupportAsset *supports[] = {&support_};
            if (!sampleGrounded(&playback, supports, 1, surface, context, arena_, batch_)) {
                arena_.reset();
                batch_.reset();
                return false;
            }
            return true;
        } catch (...) {
            arena_.reset();
            batch_.reset();
            return false;
        }
    }
    // Borrowed until the next sample (including a failed sample) or destruction.
    ActorPalette actorPalette() const noexcept {
        if (batch_.size() != 1 || !batch_.data() || !batch_.count(0))
            return {};
        return {batch_.id(0), batch_.origin(0), batch_.data() + batch_.offset(0), batch_.count(0)};
    }
    std::string_view species() const noexcept { return asset_.species; }
    const PaletteBatch &batch() const noexcept { return batch_; }
};
} // namespace wild::motion
