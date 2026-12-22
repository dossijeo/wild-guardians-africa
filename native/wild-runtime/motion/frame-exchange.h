#pragma once
#include <atomic>

namespace wild::motion {
// Single producer and single consumer; each owns at most one slot at a time.
// Store frame data externally, indexed by the returned slot. Producer writes
// only between claim/publish (or cancel); consumer reads only between
// acquire/release. Publishing replaces an unread frame. Invalid operations are
// ignored; -1 means no available claim or publication. Neither side waits.
class FrameExchange {
public:
    FrameExchange() noexcept = default;
    FrameExchange(const FrameExchange&) = delete;
    FrameExchange& operator=(const FrameExchange&) = delete;

    int claim() noexcept {
        if (writing_ != -1) return -1;
        for (int i = 0; i < 3; ++i) {
            int free = 0;
            if (slots_[i].compare_exchange_strong(free, 1, std::memory_order_acquire,
                                                  std::memory_order_relaxed)) {
                writing_ = i;
                return i;
            }
        }
        return -1;
    }
    void publish(int slot) noexcept {
        if (slot != writing_ || slot < 0 || slot >= 3) return;
        writing_ = -1;
        // The atomic exchange transfers the sole published ownership. Either
        // the reader or this exchange obtains the old index, never both.
        const int old = published_.exchange(slot, std::memory_order_acq_rel);
        if (old >= 0) slots_[old].store(0, std::memory_order_release);
    }
    void cancel(int slot) noexcept {
        if (slot != writing_ || slot < 0 || slot >= 3) return;
        writing_ = -1;
        slots_[slot].store(0, std::memory_order_release);
    }
    int acquire() noexcept {
        if (reading_ != -1) return -1;
        reading_ = published_.exchange(-1, std::memory_order_acq_rel);
        return reading_;
    }
    void release(int slot) noexcept {
        if (slot != reading_ || slot < 0 || slot >= 3) return;
        reading_ = -1;
        slots_[slot].store(0, std::memory_order_release);
    }
private:
    std::atomic<int> slots_[3]{{0}, {0}, {0}};
    std::atomic<int> published_{-1};
    int writing_ = -1; // producer thread only
    int reading_ = -1; // consumer thread only
};
} // namespace wild::motion
