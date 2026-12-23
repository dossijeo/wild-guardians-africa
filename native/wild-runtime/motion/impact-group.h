#pragma once
#include "confirmed-impact.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace wild::motion {
// Single-threaded scheduler. Owners outlive their attachment; no ownership transfer.
class ImpactGroup {
    struct Entry {
        ConfirmedImpact *owner = nullptr;
        std::uint64_t id = 0;
    };
    std::array<Entry, 3> entries_{};
    std::size_t count_ = 0, next_ = 0;
    static bool valid(const Entry &e) noexcept {
        return e.owner && e.owner->active() && e.id && e.owner->sequence().actorPalette().id == e.id &&
               e.owner->sequence().phase() != ImpactPhase::failed &&
               e.owner->sequence().phase() != ImpactPhase::empty;
    }

  public:
    ImpactGroup() = default;
    ImpactGroup(const ImpactGroup &) = delete;
    ImpactGroup &operator=(const ImpactGroup &) = delete;
    bool attach(ConfirmedImpact &owner) noexcept {
        if (count_ == entries_.size() || !owner.active())
            return false;
        const auto id = owner.sequence().actorPalette().id;
        if (!id)
            return false;
        for (std::size_t i = 0; i < count_; i++)
            if (entries_[i].owner == &owner || entries_[i].id == id)
                return false;
        entries_[count_++] = {&owner, id};
        return true;
    }
    bool detach(std::uint64_t id) noexcept {
        for (std::size_t i = 0; i < count_; i++)
            if (entries_[i].id == id) {
                for (std::size_t j = i + 1; j < count_; j++)
                    entries_[j - 1] = entries_[j];
                entries_[--count_] = {};
                if (!count_)
                    next_ = 0;
                else {
                    if (i < next_)
                        --next_;
                    if (next_ >= count_)
                        next_ = 0;
                }
                return true;
            }
        return false;
    }
    std::size_t size() const noexcept { return count_; }
    const ConfirmedImpact *at(std::size_t i) const noexcept {
        return i < count_ ? entries_[i].owner : nullptr;
    }
    bool ready() const noexcept {
        for (std::size_t i = 0; i < count_; i++)
            if (!valid(entries_[i]) || entries_[i].owner->sequence().pending() ||
                entries_[i].owner->confirmedAt() != entries_[0].owner->confirmedAt())
                return false;
        return true;
    }
    bool update(double elapsed, unsigned budget, physics::TerrainView terrain, animation::Surface surface,
                void *context) noexcept {
        if (!std::isfinite(elapsed) || elapsed < 0 || (count_ && !surface))
            return false;
        for (std::size_t i = 0; i < count_; i++)
            if (!valid(entries_[i]) || entries_[i].owner->confirmedAt() > elapsed)
                return false;
        // Accrue the same confirmed time for every owner before consuming any step.
        for (std::size_t i = 0; i < count_; i++)
            if (!entries_[i].owner->update(elapsed, 0, terrain, surface, context))
                return false;
        unsigned used = 0;
        std::size_t skipped = 0;
        while (count_ && used < budget && skipped < count_) {
            const std::size_t i = next_;
            next_ = (next_ + 1) % count_;
            auto &e = entries_[i];
            if (!valid(e))
                return false;
            if (e.owner->sequence().complete() || !e.owner->sequence().pending()) {
                ++skipped;
                continue;
            }
            const auto before = e.owner->sequence().ticks();
            if (!e.owner->update(elapsed, 1, terrain, surface, context))
                return false;
            if (e.owner->sequence().ticks() != before + 1)
                return false;
            ++used;
            skipped = 0;
        }
        return true;
    }
};
} // namespace wild::motion
