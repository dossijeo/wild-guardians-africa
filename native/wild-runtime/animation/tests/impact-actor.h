#pragma once
#include "motion-actor.h"
#include "../support.h"
#include "../../motion/animal-sampler.h"
#include "../../physics/impact.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace wild::animation {
struct ImpactActors {
    WorldActor baseline, hit, repeat, expired, clean;
};
inline ImpactActors makeImpactActors(const MotionAsset &asset, const SupportAsset &support,
                                     const WorldFrame &frame, float x, float z, float yaw, bool walking) {
    if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(yaw) || asset.species.empty())
        throw std::runtime_error("Invalid impact view");
    const char *clip = walking ? "Walking" : "Running";
    const double duration = actionDuration(asset.species, clip);
    if (!std::isfinite(duration) || duration <= 0)
        throw std::runtime_error("Missing impact action");
    const auto profile = physics::impactProfile(asset.species);
    if (!std::isfinite(profile.mass) || profile.mass <= 0 || !std::isfinite(profile.reaction))
        throw std::runtime_error("Missing impact profile");
    motion::AnimalState animal{};
    animal.id = 1;
    animal.status = walking ? "walking" : "entering";
    animal.x = x;
    animal.z = z;
    animal.heading = yaw;
    animal.motionPhase = .35 * duration;
    const auto *view = &frame;
    auto surface = [](void *context, double px, double pz) -> double {
        return (*static_cast<const WorldFrame **>(context))->heightAt(float(px), float(pz));
    };
    const double ground = surface(&view, x, z);
    if (!std::isfinite(ground))
        throw std::runtime_error("Invalid impact ground");
    physics::Hit hit{};
    hit.at = 10.1;
    hit.point = {double(x) + .38, ground + .5, double(z) + .24};
    const double lateral = std::sqrt(1 - .25 * .25);
    hit.direction = {lateral * std::cos(double(yaw)), -.25, -lateral * std::sin(double(yaw))};
    hit.ground = ground;
    hit.intensity = 2;
    motion::AnimalSampler sampler(asset, support), cleanSampler(asset, support);
    auto sample = [&](motion::AnimalSampler &s, double at, const physics::Hit *effect) {
        if (!s.sample(animal, at, surface, &view, effect, .8))
            throw std::runtime_error("Impact sampling failed");
        const auto &batch = s.batch();
        if (batch.size() != 1 || !batch.used())
            throw std::runtime_error("Missing impact palette");
        return fromMotionBatch(batch, asset.species, clip);
    };
    ImpactActors result;
    result.baseline = sample(sampler, 10, nullptr);
    result.hit = sample(sampler, 10.195, &hit);
    result.repeat = sample(sampler, 10.195, &hit);
    result.expired = sample(sampler, 11.21, &hit);
    result.clean = sample(cleanSampler, 11.21, nullptr);
    auto same = [](const WorldActor &a, const WorldActor &b) {
        if (a.bones.size() != b.bones.size() || std::abs(a.x - b.x) > 2e-5 || std::abs(a.y - b.y) > 2e-5 ||
            std::abs(a.z - b.z) > 2e-5)
            return false;
        for (std::size_t i = 0; i < a.bones.size(); i++)
            if (!std::isfinite(a.bones[i]) || !std::isfinite(b.bones[i]) ||
                std::abs(a.bones[i] - b.bones[i]) > 2e-5)
                return false;
        return true;
    };
    if (!same(result.hit, result.repeat))
        throw std::runtime_error("Repeated impact differs");
    if (!same(result.expired, result.clean))
        throw std::runtime_error("Expired impact differs from clean pose");
    return result;
}
} // namespace wild::animation
