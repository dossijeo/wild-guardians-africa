#pragma once
#include "../../motion/palette-exchange.h"
#include "../../motion/palette-upload.h"
#include <algorithm>
#include <array>
#include <chrono>
#include <cstring>
#include <iostream>
#include <stdexcept>
#include <vector>

namespace wild::animation::crowd_test {
// Replay one deterministic stream with different consumer schedules. Validate
// the read lease throughout simulated render delays, not just at acquisition.
class TransferProbe {
    using Clock = std::chrono::steady_clock;
    static constexpr int ticks = 393;
    motion::PaletteExchange exchange_;
    std::vector<motion::JointMatrix> copy_;
    std::array<std::uint32_t, 10> offsets_{};
    std::array<motion::ActorPalette, 10> actors_{};
    motion::PaletteFrame held_{};
    std::array<double, ticks> sendUs_{}, copyUs_{};
    int consumed_ = 0;

    static double elapsed(Clock::time_point start) {
        return std::chrono::duration<double, std::micro>(Clock::now() - start).count();
    }

    void validateHeld() const {
        if (held_.batch && (held_.batch->used() != copy_.size() ||
                            std::memcmp(copy_.data(), held_.batch->data(), copy_.size() * sizeof(copy_[0]))))
            throw std::runtime_error("Held palette overwritten");
    }

  public:
    explicit TransferProbe(std::size_t joints) : exchange_(10, joints), copy_(joints) {}
    template <class Actors> void step(const Actors &actors, int tick, int period) {
        const auto start = Clock::now();
        for (std::size_t i = 0; i < actors_.size(); ++i) {
            const auto &a = *actors[i];
            const auto pose = a.instance.view();
            actors_[i] = {i + 1,
                          {pose.root.v[0], pose.root.v[1], pose.root.v[2]},
                          a.instance.palette(),
                          a.shared.asset.rig.jointCount()};
        }
        const auto sequence = static_cast<std::uint64_t>(tick + 1);
        if (!exchange_.publish(sequence, actors_.data(), actors_.size()))
            throw std::runtime_error("Palette publication failed");
        sendUs_[tick] = elapsed(start);
        validateHeld();
        if (tick + 1 < ticks && (!period || tick % period != 0))
            return;
        if (held_.batch)
            exchange_.release();
        const auto readStart = Clock::now();
        held_ = exchange_.acquire();
        if (!held_.batch || held_.sequence != sequence || held_.batch->size() != actors_.size() ||
            !motion::copyPalette(*held_.batch, copy_.data(), copy_.size() * sizeof(copy_[0]), offsets_.data(),
                                 offsets_.size()))
            throw std::runtime_error("Palette consumption failed");
        copyUs_[consumed_++] = elapsed(readStart);
        std::size_t first = 0;
        for (std::size_t i = 0; i < actors_.size(); ++i) {
            const auto &src = actors_[i];
            if (held_.batch->id(i) != src.id || held_.batch->origin(i) != src.origin ||
                held_.batch->count(i) != src.count || offsets_[i] != 4 * first ||
                src.count > copy_.size() - first ||
                std::memcmp(copy_.data() + first, src.data, src.count * sizeof(copy_[0])))
                throw std::runtime_error("Palette transfer mismatch");
            first += src.count;
        }
        validateHeld();
        if (period == 1 || tick + 1 == ticks) {
            exchange_.release();
            held_ = {};
        }
    }
    void report(int period) {
        const int expected = period ? 2 + (ticks - 2) / period : 1;
        if (consumed_ != expected || held_.batch)
            throw std::runtime_error("Unexpected reader cadence");
        std::sort(sendUs_.begin(), sendUs_.end());
        std::sort(copyUs_.begin(), copyUs_.begin() + consumed_);
        std::cout << "transfer period=" << period << " published=" << ticks << " read=" << consumed_
                  << " matrixBytes=" << copy_.size() * sizeof(copy_[0])
                  << " publishP95_us=" << sendUs_[(ticks * 95 + 99) / 100 - 1]
                  << " acquireCopyP95_us=" << copyUs_[(consumed_ * 95 + 99) / 100 - 1] << "\n";
    }
};
} // namespace wild::animation::crowd_test
