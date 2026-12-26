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
    PoseView launch_{};

    bool renderPlayback(const Playback &playback, const physics::Response *reaction, double key,
                        animation::Surface surface, void *context, ImpactHistory *history, bool useImpact,
                        bool wantLaunch = false) noexcept {
        const auto *local = playback.walk ? walkScratch_.data() : nullptr;
        if (!reaction) {
            const animation::SupportAsset *supports[] = {&support_};
            double lift = 0;
            if (!sampleGrounded(&playback, supports, 1, surface, context, arena_, batch_,
                                wantLaunch ? &lift : nullptr))
                return false;
            if ((useImpact || (wantLaunch && local)) &&
                !impact_.prepare(playback.id, arena_.view(playback.id), local, animation::lionSpine, nullptr,
                                 0, history))
                return false;
            if (wantLaunch) {
                launch_ = (useImpact || local) ? impact_.view() : arena_.view(playback.id);
                launch_.model.v[1] += lift;
                if (!std::isfinite(launch_.model.v[1])) {
                    launch_ = {};
                    return false;
                }
            }
        } else {
            if (!samplePlayback(&playback, 1, arena_, batch_))
                return false;
            animation::Lift lift{};
            if (!animation::measureLift(support_, batch_.data(), batch_.used(), batch_.origin(0), nullptr,
                                        nullptr, lift, animation::LiftPass::Ground))
                return false;
            auto base = arena_.view(playback.id);
            base.model.v[1] = lift.ground;
            if (!impact_.prepare(playback.id, base, local, animation::lionSpine, reaction, key, history))
                return false;
            batch_.reset();
            if (!batch_.append(playback.id, asset_.rig, impact_.view()) ||
                !animation::measureLift(support_, batch_.data(), batch_.used(), batch_.origin(0), surface,
                                        context, lift, animation::LiftPass::Feet) ||
                !batch_.elevate(0, lift.terrain))
                return false;
        }
        if (useImpact)
            impact_.commit(history);
        return true;
    }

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
        launch_ = {};
        arena_.reset();
        batch_.reset();
        if (!surface || !std::isfinite(animal.x) || !std::isfinite(animal.z))
            return false;
        auto fail = [&]() noexcept {
            launch_ = {};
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
            if (!renderPlayback(playback, status == physics::ImpactResult::Active ? &reaction : nullptr,
                                hit ? key.value_or(hit->at) : 0, surface, context, nullptr, true,
                                status == physics::ImpactResult::Inactive))
                return fail();
            return true;
        } catch (...) {
            return fail();
        }
    }
    // Resolved canonical time; optional history is owned exclusively by the caller.
    bool sampleAction(std::uint64_t id, std::string_view name, double time, double x, double z,
                      double heading, animation::Surface surface, void *context,
                      ImpactHistory *history = nullptr, const physics::Hit *hit = nullptr, double elapsed = 0,
                      double radius = .7, std::optional<double> key = {}) noexcept {
        launch_ = {};
        arena_.reset();
        batch_.reset();
        if (!id || name.empty() || !surface || !std::isfinite(time) || time < 0 || !std::isfinite(x) ||
            !std::isfinite(z) || !std::isfinite(heading) ||
            (hit && (!history || !std::isfinite(radius) || radius <= 0)) || elapsed < 0 ||
            !std::isfinite(elapsed) || (key && !std::isfinite(*key)))
            return false;
        physics::Response reaction{};
        const auto status = hit ? physics::impactResponse(*hit, physics::impactProfile(asset_.species),
                                                          elapsed, x, z, heading, radius, reaction)
                                : physics::ImpactResult::Inactive;
        if (status == physics::ImpactResult::Invalid)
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
            if (!renderPlayback(playback, status == physics::ImpactResult::Active ? &reaction : nullptr,
                                hit ? key.value_or(hit->at) : 0, surface, context, history,
                                history != nullptr, status == physics::ImpactResult::Inactive)) {
                launch_ = {};
                arena_.reset();
                batch_.reset();
                return false;
            }
            return true;
        } catch (...) {
            launch_ = {};
            arena_.reset();
            batch_.reset();
            return false;
        }
    }
    // Available after a successful non-reactive sample or sampleAction; invalidated by the next call.
    PoseView launchPose() const noexcept { return launch_; }
    // Borrowed until the next sample (including a failed sample) or destruction.
    ActorPalette actorPalette() const noexcept {
        if (batch_.size() != 1 || !batch_.data() || !batch_.count(0))
            return {};
        return {batch_.id(0), batch_.origin(0), batch_.data() + batch_.offset(0), batch_.count(0)};
    }
    const animation::MotionAsset &asset() const noexcept { return asset_; }
    std::string_view species() const noexcept { return asset_.species; }
    const PaletteBatch &batch() const noexcept { return batch_; }
};
} // namespace wild::motion
