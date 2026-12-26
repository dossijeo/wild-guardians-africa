#pragma once
#include "campaign-core.h"
#include <array>
#include <algorithm>
#include <atomic>
#include <utility>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <limits>
#include <string>

namespace wild::campaign {
// This wrapper is single-threaded: the underlying wg group and exit buffers
// are process-global. Session operations and borrowed views must not overlap.
class NativeSolver {
  public:
    using Handle = std::uint64_t;
    struct Pose {
        const double *origin = nullptr;
        const motion::JointMatrix *joints = nullptr;
        unsigned count = 0;
    };
    struct Exit {
        const motion::Transform *transforms = nullptr;
        unsigned bones = 0;
    };

  private:
    struct Slot {
        Driver *driver = nullptr;
        std::uint32_t generation = 0;
        bool active = false;
        bool ready = false;
    };
    inline static std::atomic<std::uint32_t> nextGeneration_{1};
    static std::uint32_t generation() noexcept {
        auto n = nextGeneration_.load(std::memory_order_relaxed);
        while (n) {
            const auto next = n == std::numeric_limits<std::uint32_t>::max() ? 0 : n + 1;
            if (nextGeneration_.compare_exchange_weak(n, next, std::memory_order_relaxed))
                return n;
        }
        return 0;
    }
    std::array<Slot, 128> slots_{};
    std::string packs_;
    bool closed_ = false;
    Slot *slot(Handle h) noexcept {
        const auto low = static_cast<std::uint32_t>(h);
        const auto generation = static_cast<std::uint32_t>(h >> 32);
        if (closed_ || !low || low > slots_.size())
            return nullptr;
        auto &s = slots_[low - 1];
        return s.driver && s.generation == generation ? &s : nullptr;
    }
    static bool copyInput(Driver *d, const char *data, std::size_t n) noexcept {
        if (!data || !n || n > 8192)
            return false;
        char *dst = wg_input(d, static_cast<unsigned>(n));
        if (!dst)
            return false;
        std::memcpy(dst, data, n);
        return true;
    }

  public:
    explicit NativeSolver(std::string packs) : packs_(std::move(packs)) {}
    NativeSolver(const NativeSolver &) = delete;
    NativeSolver &operator=(const NativeSolver &) = delete;
    NativeSolver(NativeSolver &&) = delete;
    NativeSolver &operator=(NativeSolver &&) = delete;
    ~NativeSolver() { close(); }
    Handle create() noexcept {
        if (closed_ || packs_.empty())
            return 0;
        for (std::size_t i = 0; i < slots_.size(); ++i) {
            auto &s = slots_[i];
            if (s.driver)
                continue;
            auto *d = wg_create();
            if (!d)
                return 0;
            if (!wg_set_motion_path(d, packs_.c_str())) {
                wg_destroy(d);
                return 0;
            }
            const auto g = generation();
            if (!g) {
                wg_destroy(d);
                return 0;
            }
            s.generation = g;
            s.driver = d;
            s.active = s.ready = false;
            return (Handle(g) << 32) | Handle(i + 1);
        }
        return 0;
    }
    bool release(Handle h) noexcept {
        auto *s = slot(h);
        if (!s)
            return false;
        wg_destroy(s->driver);
        s->driver = nullptr;
        s->active = s->ready = false;
        s->generation = 0;
        return true;
    }
    void close() noexcept {
        if (closed_)
            return;
        for (auto &s : slots_) {
            if (s.driver)
                wg_destroy(s.driver);
            s.driver = nullptr;
            s.active = s.ready = false;
        }
        closed_ = true;
    }
    bool tile(Handle h, int x, int z, const float *samples, std::size_t count) noexcept {
        auto *s = slot(h);
        if (!s || !samples || count != 49u * 49u)
            return false;
        float *dst = wg_tile(s->driver, x, z);
        s->ready = false;
        if (!dst)
            return false;
        std::memcpy(dst, samples, count * sizeof(float));
        return true;
    }
    bool clearBoxes(Handle h) noexcept {
        auto *s = slot(h);
        if (!s)
            return false;
        wg_clear_boxes(s->driver);
        s->ready = false;
        return true;
    }
    bool box(Handle h, double x, double y, double z, double X, double Y, double Z) noexcept {
        auto *s = slot(h);
        if (!s)
            return false;
        const bool ok = wg_box(s->driver, x, y, z, X, Y, Z) != 0;
        if (ok)
            s->ready = false;
        return ok;
    }
    bool start(Handle h, const char *record, std::size_t n, double source, double since) noexcept {
        auto *s = slot(h);
        if (!s || s->active || !copyInput(s->driver, record, n))
            return false;
        if (!wg_start(s->driver, static_cast<unsigned>(n), source, since))
            return false;
        s->active = true;
        s->ready = false;
        return true;
    }
    bool strike(Handle h, const char *record, std::size_t n, double heading, double confirmed) noexcept {
        auto *s = slot(h);
        if (!s || !s->active || !s->ready || !copyInput(s->driver, record, n))
            return false;
        const bool ok = wg_strike(s->driver, static_cast<unsigned>(n), heading, confirmed) != 0;
        if (ok || !wg_origin(s->driver))
            s->ready = false;
        return ok;
    }
    // Phases are copied into caller storage; no allocations or JSON each step.
    bool step(const Handle *handles, std::size_t count, double elapsed, unsigned budget, int *phases,
              double *results = nullptr) noexcept {
        if (closed_ || !handles || !phases || !count || count > slots_.size())
            return false;
        std::array<Slot *, 128> accepted{};
        for (std::size_t i = 0; i < count; ++i) {
            auto *s = slot(handles[i]);
            if (!s || !s->active)
                return false;
            for (std::size_t j = 0; j < i; ++j)
                if (accepted[j] == s)
                    return false;
            accepted[i] = s;
        }
        auto **input = wg_group_input(static_cast<unsigned>(count));
        if (!input)
            return false;
        for (std::size_t i = 0; i < count; ++i) {
            accepted[i]->ready = false;
            input[i] = accepted[i]->driver;
        }
        const double *result = wg_step_group(static_cast<unsigned>(count), elapsed, budget);
        if (!result)
            return false;
        for (std::size_t i = 0; i < count; ++i) {
            phases[i] = static_cast<int>(result[4 * i]);
            if (results)
                std::copy_n(result + 4 * i, 4, results + 4 * i);
            accepted[i]->ready = true;
        }
        return true;
    }
    // Borrowed until next mutation of this driver; exit additionally shares a
    // process-global buffer. The caller must copy before another solver call.
    Pose pose(Handle h) noexcept {
        auto *s = slot(h);
        if (!s || !s->active || !s->ready)
            return {};
        const auto *origin = wg_origin(s->driver);
        const auto n = wg_joints(s->driver);
        const auto *joints = wg_palette(s->driver);
        return origin && joints && n ? Pose{origin, joints, n} : Pose{};
    }
    Exit exit(Handle h, double acceptedX, double acceptedZ) noexcept {
        auto *s = slot(h);
        if (!s || !s->active || !s->ready)
            return {};
        const auto n = wg_exit_bones(s->driver);
        if (!n)
            return {};
        const auto *p = wg_exit(s->driver, acceptedX, acceptedZ);
        return p ? Exit{p, n} : Exit{};
    }
    // -1 means unavailable or invalid handle, matching wg_retains.
    int retains(Handle h, double dt) noexcept {
        auto *s = slot(h);
        return s && s->active && s->ready ? wg_retains(s->driver, dt) : -1;
    }
    bool reset(Handle h) noexcept {
        auto *s = slot(h);
        if (!s)
            return false;
        wg_reset(s->driver);
        s->active = s->ready = false;
        return true;
    }
};
} // namespace wild::campaign
