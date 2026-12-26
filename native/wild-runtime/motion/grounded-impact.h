#pragma once
#include "animal-sampler.h"
#include "impact-session.h"
#include <cmath>

namespace wild::motion {
// Both the campaign and the compatibility projection capture the same
// ordinary grounded pose, before the reaction affects the animal's rig.
inline bool startGroundedImpact(ImpactSession &session, AnimalSampler &sampler, const CampaignAnimal &animal,
                                const physics::Hit &hit, double radius, double key, double sourceTime,
                                double since, animation::Surface surface, void *context) noexcept {
    const auto id = animal.state.id;
    if (!surface || !id || session.find(id) || animal.species != sampler.species() || !std::isfinite(since) ||
        !std::isfinite(sourceTime) || !std::isfinite(hit.at) || !std::isfinite(key) || key < 0 ||
        key > sourceTime || sourceTime >= hit.at || sourceTime > since || hit.at > since + 1e-8 ||
        !std::isfinite(radius) || radius <= 0)
        return false;
    if (!sampler.sample(animal.state, sourceTime, surface, context, &hit, radius, key))
        return false;
    const auto pose = sampler.launchPose();
    return pose.bones && pose.count &&
           session.start(animal.species, id, pose, hit, animal.state.heading, since);
}
} // namespace wild::motion
