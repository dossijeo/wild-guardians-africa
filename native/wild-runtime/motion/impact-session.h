#pragma once
#include "impact-group.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <stdexcept>
#include <string_view>

namespace wild::motion {
struct ImpactSlot {
    std::string_view species;
    ConfirmedImpact *owner;
};
// Slots and species strings remain immutable. Owners are exclusively borrowed.
// All three must outlive the session.
class ImpactSession {
    struct Active {
        std::uint64_t id = 0;
        ConfirmedImpact *owner = nullptr;
    };
    const ImpactSlot *slots_;
    std::size_t count_;
    std::array<Active, 3> active_{};
    ImpactGroup group_;

  public:
    ImpactSession(const ImpactSlot *slots, std::size_t count) : slots_(slots), count_(count) {
        if (count && !slots)
            throw std::invalid_argument("Missing impact slots");
        for (std::size_t i = 0; i < count; i++) {
            if (slots[i].species.empty() || !slots[i].owner || slots[i].owner->active() ||
                slots[i].owner->species() != slots[i].species)
                throw std::invalid_argument("Invalid impact slot");
            for (std::size_t j = 0; j < i; j++)
                if (slots[i].owner == slots[j].owner)
                    throw std::invalid_argument("Duplicate impact owner");
        }
    }
    ImpactSession(const ImpactSession &) = delete;
    ImpactSession &operator=(const ImpactSession &) = delete;
    ~ImpactSession() { reset(); }
    bool start(std::string_view species, std::uint64_t id, const PoseView &pose, const physics::Hit &hit,
               double heading, double since) noexcept {
        if (species.empty() || !id || find(id) || !std::isfinite(since) || since < 0 ||
            !std::isfinite(hit.at) || hit.at > since + 1e-8 || group_.size() >= active_.size())
            return false;
        Active *record = nullptr;
        for (auto &a : active_)
            if (!a.owner) {
                record = &a;
                break;
            }
        if (!record)
            return false;
        ConfirmedImpact *owner = nullptr;
        for (std::size_t i = 0; i < count_; i++)
            if (slots_[i].species == species && !slots_[i].owner->active()) {
                bool retained = false;
                for (const auto &a : active_)
                    if (a.owner == slots_[i].owner)
                        retained = true;
                if (!retained) {
                    owner = slots_[i].owner;
                    break;
                }
            }
        if (!owner || !owner->start(id, pose, hit, heading, since))
            return false;
        if (!group_.attach(*owner)) {
            owner->release();
            return false;
        }
        *record = {id, owner};
        return true;
    }
    bool update(double elapsed, unsigned budget, physics::TerrainView terrain, animation::Surface surface,
                void *context) noexcept {
        return group_.update(elapsed, budget, terrain, surface, context);
    }
    bool strike(std::uint64_t id, const physics::Hit &hit, double heading, double confirmedAt) noexcept {
        ConfirmedImpact *owner = nullptr;
        for (auto &a : active_)
            if (a.id == id)
                owner = a.owner;
        if (!owner || !owner->active() || !std::isfinite(heading))
            return false;
        const auto phase = owner->sequence().phase();
        if (phase == ImpactPhase::falling || phase == ImpactPhase::rolling)
            return owner->reimpulse(id, hit, confirmedAt);
        if (phase == ImpactPhase::rising || phase == ImpactPhase::generic)
            return owner->relaunch(id, hit, confirmedAt, heading);
        return false;
    }
    bool release(std::uint64_t id) noexcept {
        for (auto &a : active_)
            if (a.id == id && a.owner) {
                if (!group_.detach(id))
                    return false;
                a.owner->release();
                a = {};
                return true;
            }
        return false;
    }
    void reset() noexcept {
        for (auto &a : active_)
            if (a.owner) {
                group_.detach(a.id);
                a.owner->release();
                a = {};
            }
    }
    const ImpactGroup &group() const noexcept { return group_; }
    const ConfirmedImpact *find(std::uint64_t id) const noexcept {
        if (!id)
            return nullptr;
        for (const auto &a : active_)
            if (a.id == id)
                return a.owner;
        return nullptr;
    }
};
} // namespace wild::motion
