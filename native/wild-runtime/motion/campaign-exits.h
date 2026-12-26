#pragma once
#include "animal-motion.h"
#include "../physics/ragdoll.h"
#include "exit-blend.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <utility>

namespace wild::motion {
// Single render-thread owner. Palette data is borrowed until this slot changes.
class CampaignExits {
    static constexpr std::size_t capacity = 128;
    struct Slot {
        std::uint64_t id = 0;
        std::shared_ptr<const AnimalMotion> asset;
        // Declared after asset so the blend's rig and species references die first.
        std::unique_ptr<ExitBlend> blend;
        double at = 0;
        bool seen = false;
    };
    std::array<Slot, capacity> slots_{};
    Slot *find(std::uint64_t id) noexcept {
        if (!id)
            return nullptr;
        for (auto &slot : slots_)
            if (slot.id == id)
                return &slot;
        return nullptr;
    }
    static void retire(Slot &slot) noexcept {
        if (slot.blend)
            slot.blend->reset();
        slot.id = 0;
        slot.at = 0;
        slot.seen = false;
    }

  public:
    unsigned starts = 0, draws = 0, ends = 0, failures = 0, cancelled = 0;
    void beginFrame() noexcept {
        for (auto &slot : slots_)
            slot.seen = false;
    }
    bool start(std::uint64_t id, std::shared_ptr<const AnimalMotion> asset, const PoseView &pose, double at) {
        if (!id || !asset || !std::isfinite(at) || at < 0 || find(id)) {
            ++failures;
            return false;
        }
        Slot *chosen = nullptr;
        // Reuse a dormant workspace for this exact asset; do not bind a rig to
        // a different allocation, even if its species name is the same.
        for (auto &slot : slots_)
            if (!slot.id && slot.blend && slot.asset == asset) {
                chosen = &slot;
                break;
            }
        if (!chosen)
            for (auto &slot : slots_)
                if (!slot.id) {
                    chosen = &slot;
                    break;
                }
        if (!chosen) {
            ++failures;
            return false;
        }
        try {
            if (!chosen->blend || chosen->asset != asset) {
                // Construct first so failure leaves the cached slot usable.
                auto replacement = std::make_unique<ExitBlend>(asset->asset);
                chosen->blend.reset(); // release old references before old asset
                chosen->asset = std::move(asset);
                chosen->blend = std::move(replacement);
            }
            if (!chosen->blend->start(id, pose, at, .3)) {
                ++failures;
                return false;
            }
            chosen->id = id;
            chosen->at = at;
            chosen->seen = false;
            ++starts;
            return true;
        } catch (...) {
            ++failures;
            return false;
        }
    }
    ActorPalette sample(std::uint64_t id, const PoseView &target, double elapsed) noexcept {
        Slot *slot = find(id);
        if (!slot)
            return {};
        if (!std::isfinite(elapsed)) {
            ++failures;
            retire(*slot);
            return {};
        }
        const double time = elapsed < slot->at ? slot->at : elapsed;
        // ExitBlend rejects clock regression after a previously committed sample.
        if (!slot->blend->sample(id, target, time)) {
            ++failures;
            retire(*slot);
            return {};
        }
        slot->seen = true;
        if (slot->blend->complete()) {
            ++ends;
            retire(*slot);
            return {};
        }
        const auto row = slot->blend->actorPalette();
        if (row.id != id || !row.data || !row.count) {
            ++failures;
            retire(*slot);
            return {};
        }
        ++draws;
        return row;
    }
    void onHit(std::uint64_t id, double time) noexcept {
        if (const auto *slot = find(id); slot && time >= slot->at)
            cancel(id);
    }
    void cancel(std::uint64_t id) noexcept {
        if (auto *slot = find(id)) {
            retire(*slot);
            ++cancelled;
        }
    }
    void endFrame() noexcept {
        for (auto &slot : slots_)
            if (slot.id && !slot.seen) {
                retire(slot);
                ++cancelled;
            }
    }
    void clear() noexcept {
        for (auto &slot : slots_) {
            if (slot.id) {
                retire(slot);
                ++cancelled;
            }
            slot.blend.reset();
            slot.asset.reset();
        }
    }
};
} // namespace wild::motion
