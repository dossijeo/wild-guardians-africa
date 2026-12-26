#pragma once
#include "impact-presentation.h"
#include <cmath>
#include <cstdint>
#include <string>

namespace wild::motion {
// Diagnostic one-owner bridge. Caller supplies tracker events from one session;
// it retains no JSON or palette. Invalid events never expose an old pose.
class ObservedImpactDrive {
    ImpactSession &session_;
    AnimalSampler &sampler_;
    std::uint64_t id_ = 0;
    std::uint64_t seq_ = 0;
    double since_ = 0, last_ = 0;
    std::string sessionId_;
    bool published_ = false;

  public:
    ObservedImpactDrive(ImpactSession &session, AnimalSampler &sampler)
        : session_(session), sampler_(sampler) {}
    ObservedImpactDrive(const ObservedImpactDrive &) = delete;
    ObservedImpactDrive &operator=(const ObservedImpactDrive &) = delete;
    bool observe(OwnerEvent event, const ImpactTracker &tracker, std::uint64_t id, double elapsed,
                 unsigned budget, physics::TerrainView terrain, animation::Surface surface,
                 void *context) noexcept {
        published_ = false;
        if (!id || !std::isfinite(elapsed) || elapsed < 0 || !surface)
            return false;
        if (event == OwnerEvent::released) {
            if (!id_ || id != id_ || tracker.owner().id || elapsed < last_ ||
                !tracker.follows(sessionId_, id_, seq_, elapsed))
                return false;
            if (!session_.release(id_))
                return false;
            id_ = seq_ = 0;
            since_ = last_ = 0;
            sessionId_.clear();
            return true;
        }
        if (event != OwnerEvent::entered && event != OwnerEvent::active)
            return false;
        const auto &owner = tracker.owner();
        if (!tracker.follows(owner.session, id, seq_, elapsed) || owner.id != id || owner.session.empty() ||
            !owner.seq || !std::isfinite(owner.since) || elapsed < owner.since)
            return false;
        if (event == OwnerEvent::entered) {
            if (id_ || !startObservedImpact(session_, tracker, sampler_, surface, context))
                return false;
            try {
                sessionId_ = owner.session;
            } catch (...) {
                session_.release(id);
                return false;
            }
            id_ = id;
            since_ = owner.since;
            last_ = owner.since;
            seq_ = owner.seq;
        } else {
            if (!id_ || id != id_ || owner.session != sessionId_ || owner.since != since_ ||
                owner.seq <= seq_ || elapsed < last_)
                return false;
            seq_ = owner.seq;
        }
        if (!session_.update(elapsed, budget, terrain, surface, context))
            return false;
        last_ = elapsed;
        const auto *owned = session_.find(id_);
        published_ = owned && owned->active() && session_.group().ready() &&
                     owned->confirmedAt() == elapsed && owned->sequence().actorPalette().data;
        return true;
    }
    // Repeat the same confirmed time to drain a previously accepted budget.
    bool drain(double elapsed, unsigned budget, physics::TerrainView terrain, animation::Surface surface,
               void *context) noexcept {
        published_ = false;
        if (!id_ || elapsed != last_ || !surface ||
            !session_.update(elapsed, budget, terrain, surface, context))
            return false;
        const auto *owned = session_.find(id_);
        published_ = owned && owned->active() && session_.group().ready() &&
                     owned->confirmedAt() == elapsed && owned->sequence().actorPalette().data;
        return true;
    }
    ActorPalette palette() const noexcept {
        if (!published_ || !id_)
            return {};
        const auto *owner = session_.find(id_);
        return owner && owner->active() ? owner->sequence().actorPalette() : ActorPalette{};
    }
};
} // namespace wild::motion
