#pragma once
#include "impact-session.h"
#include "impact-tracker.h"
#include "animal-sampler.h"
#include "campaign-animal.h"
#include "live-hit.h"
#include <cmath>

namespace wild::motion {
// Diagnostic adapter for an already observed `entered` event. All campaign
// authority and release decisions remain external. No JSON or pose is retained.
// A false return must leave the existing physical presentation in use.
inline bool startObservedImpact(ImpactSession &session, const ImpactTracker &tracker, AnimalSampler &sampler,
                                animation::Surface surface, void *context) noexcept {
    const auto &owner = tracker.owner();
    const auto &source = tracker.source();
    if (!surface || !owner.id || !owner.hasHit || owner.species != sampler.species() ||
        !std::isfinite(owner.since) || !std::isfinite(tracker.sourceTime()) ||
        tracker.sourceTime() > owner.since || session.find(owner.id))
        return false;
    CampaignAnimal animal{};
    LiveHit impact{};
    if (readCampaignAnimal(source, animal) != AnimalRead::ready || animal.state.id != owner.id ||
        animal.species != owner.species || !readLiveHit(source, owner.id, impact) || impact.key != owner.at ||
        impact.hit.at != owner.impactAt || impact.hit.at > owner.since + 1e-8 ||
        tracker.sourceTime() >= impact.hit.at)
        return false;
    // Capture the ordinary pose before the contact. sample() has no active
    // reaction at this time and provides the corrected grounded launch pose.
    if (!sampler.sample(animal.state, tracker.sourceTime(), surface, context, &impact.hit, impact.radius,
                        impact.key))
        return false;
    const auto pose = sampler.launchPose();
    if (!pose.bones || !pose.count)
        return false;
    return session.start(animal.species, owner.id, pose, impact.hit, animal.state.heading, owner.since);
}
} // namespace wild::motion
