#pragma once
#include "frame-exchange.h"
#include "palette-batch.h"
#include <array>
#include <cstddef>
#include <cstdint>
#include <type_traits>

namespace wild::motion {
struct PaletteFrame {
    std::uint64_t sequence = 0;
    const PaletteBatch *batch = nullptr;
};

// One producer and one consumer. A borrowed batch expires at release().
class PaletteExchange {
  public:
    PaletteExchange(std::size_t maxActors, std::size_t maxJoints)
        : maxActors_(maxActors),
          batches_{PaletteBatch(maxActors, maxJoints, 0), PaletteBatch(maxActors, maxJoints, 0),
                   PaletteBatch(maxActors, maxJoints, 0)} {}
    PaletteExchange(const PaletteExchange &) = delete;
    PaletteExchange &operator=(const PaletteExchange &) = delete;
    std::size_t maxActors() const noexcept { return maxActors_; }
    template <class Read> bool publishRows(std::uint64_t sequence, std::size_t count, Read read) noexcept {
        static_assert(std::is_nothrow_invocable_r_v<ActorPalette, Read &, std::size_t>,
                      "Row reader must return ActorPalette without throwing");
        if (count > maxActors_ || sequence == 0 || sequence <= last_)
            return false;
        const int slot = exchange_.claim();
        if (slot < 0)
            return false;
        auto &batch = batches_[slot];
        batch.reset();
        for (std::size_t i = 0; i < count; ++i) {
            const ActorPalette row = read(i);
            // Copy before invoking the reader again: its storage is borrowed.
            if (!batch.appendPalette(row.id, row.origin, row.data, row.count)) {
                exchange_.cancel(slot);
                return false;
            }
        }
        sequences_[slot] = sequence;
        last_ = sequence;
        exchange_.publish(slot);
        return true;
    }
    bool publish(std::uint64_t sequence, const ActorPalette *actors, std::size_t count) noexcept {
        if (count && !actors)
            return false;
        return publishRows(sequence, count, [actors](std::size_t i) noexcept { return actors[i]; });
    }
    PaletteFrame acquire() noexcept {
        if (reading_ >= 0)
            return {};
        const int slot = exchange_.acquire();
        if (slot < 0)
            return {};
        reading_ = slot;
        return {sequences_[slot], &batches_[slot]};
    }
    void release() noexcept {
        if (reading_ < 0)
            return;
        const int slot = reading_;
        reading_ = -1;
        exchange_.release(slot);
    }

  private:
    const std::size_t maxActors_;
    FrameExchange exchange_;
    std::array<PaletteBatch, 3> batches_;
    std::array<std::uint64_t, 3> sequences_{};
    std::uint64_t last_ = 0; // producer only
    int reading_ = -1;       // consumer only
};
} // namespace wild::motion
