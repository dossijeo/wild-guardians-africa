#pragma once
#include "impact-assets.h"
#include "grounded-impact.h"
#include <array>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <vector>

namespace wild::motion {
// Single actor and producer. Assets must outlive this workspace. The caller owns
// authority, confirmed timing and the lifetime of terrain/surface inputs.
class CampaignImpact {
    const ImpactAssets &assets_;
    AnimalSampler sampler_;
    ConfirmedImpact owner_;
    std::array<ImpactSlot, 1> slots_;
    ImpactSession session_;
    std::vector<JointMatrix> scratch_;
    std::uint64_t id_ = 0;
    bool valid_ = false;

  public:
    explicit CampaignImpact(const ImpactAssets &assets)
        : assets_(assets), sampler_(assets_.motion->asset, assets_.motion->support),
          owner_(assets_.motion->asset, assets_.colliders, assets_.clip, assets_.recovery),
          slots_{{{assets_.motion->asset.species, &owner_}}}, session_(slots_.data(), slots_.size()),
          scratch_(assets_.motion->asset.rig.jointCount()) {
        if (scratch_.empty())
            throw std::invalid_argument("CampaignImpact empty rig");
    }
    CampaignImpact(const CampaignImpact &) = delete;
    CampaignImpact &operator=(const CampaignImpact &) = delete;
    CampaignImpact(CampaignImpact &&) = delete;
    CampaignImpact &operator=(CampaignImpact &&) = delete;

    bool start(const CampaignAnimal &animal, const physics::Hit &hit, double radius, double key,
               double sourceTime, double since, animation::Surface surface, void *context) noexcept {
        if (id_ || !startGroundedImpact(session_, sampler_, animal, hit, radius, key, sourceTime, since,
                                        surface, context))
            return false;
        id_ = animal.state.id;
        valid_ = session_.group().ready();
        return true;
    }
    bool update(double elapsed, unsigned budget, physics::TerrainView terrain, animation::Surface surface,
                void *context) noexcept {
        if (!id_ || !owner_.active()) {
            valid_ = false;
            return false;
        }
        valid_ = false;
        if (!session_.update(elapsed, budget, terrain, surface, context))
            return false;
        valid_ = owner_.active() && session_.group().ready();
        return true;
    }
    // Uses the session's original timing and phase checks for reimpulse/relaunch.
    bool strike(const physics::Hit &hit, double heading, double confirmedAt) noexcept {
        if (!id_ || !owner_.active())
            return false;
        const bool accepted = session_.strike(id_, hit, heading, confirmedAt);
        valid_ = owner_.active() && session_.group().ready();
        return accepted;
    }
    std::uint64_t pending() const noexcept { return owner_.sequence().pending(); }
    physics::DynamicRig contactRig() noexcept { return owner_.contactRig(); }
    bool ready() const noexcept { return valid_ && owner_.active() && session_.group().ready(); }
    int retainsThrough(double dt) const noexcept { return ready() ? owner_.retainsThrough(dt) : -1; }
    ImpactPhase phase() const noexcept {
        return owner_.active() ? owner_.sequence().phase() : ImpactPhase::empty;
    }
    // Borrowed from the solver; invalidated by the next update, strike, reset or destruction.
    PoseView completedPose() const noexcept {
        return ready() && phase() == ImpactPhase::complete ? owner_.sequence().completedPose() : PoseView{};
    }
    bool origin(animation::Surface surface, void *context, std::array<double, 3> &out) const noexcept {
        return ready() && owner_.sequence().projectOrigin(surface, context, out);
    }
    // Borrowed scratch: valid only until the next palette call or destruction.
    ActorPalette palette(animation::Surface surface, void *context) noexcept {
        if (!ready() || !surface)
            return {};
        return owner_.sequence().project(surface, context, scratch_.data(), scratch_.size());
    }
    void reset() noexcept {
        session_.reset();
        id_ = 0;
        valid_ = false;
    }
};
} // namespace wild::motion
