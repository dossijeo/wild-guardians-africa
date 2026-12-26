#pragma once
#include "opening-decoder.h"
#include <array>
#include <cstdio>
#include <cmath>
#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <memory>
#include <mutex>
#include <thread>

// A single producer owns the decoder. A delivered frame remains borrowed until
// the consumer's next poll or stop. No callback runs under the mutex.
class OpeningStream {
    static constexpr std::size_t bytes = 1280u * 720u * 4u;
    enum class State { free, writing, queued, held };
    struct Slot {
        std::unique_ptr<std::uint8_t[]> data;
        State state = State::free;
        double pts = 0;
    };
    std::array<Slot, 3> slots_{};
    std::array<int, 3> queue_{};
    std::size_t count_ = 0;
    int held_ = -1;
    bool cancel_ = false, failed_ = false, eof_ = false, first_ = true;
    mutable std::mutex mutex_;
    std::condition_variable changed_;
    std::thread worker_;
    void run(std::filesystem::path path) noexcept {
        try {
            OpeningDecoder decoder;
            double firstPts = 0;
            if (!decoder.open(path)) {
                std::fprintf(stderr, "Opening: %s\n", decoder.error.c_str());
                std::lock_guard<std::mutex> lock(mutex_);
                failed_ = true;
                return;
            }
            for (;;) {
                int index = -1;
                {
                    std::unique_lock<std::mutex> lock(mutex_);
                    changed_.wait(lock, [&] {
                        if (cancel_)
                            return true;
                        for (const auto &s : slots_)
                            if (s.state == State::free)
                                return true;
                        return false;
                    });
                    if (cancel_)
                        return;
                    for (int i = 0; i < 3; ++i)
                        if (slots_[i].state == State::free) {
                            index = i;
                            break;
                        }
                    slots_[index].state = State::writing;
                }
                double pts = 0;
                bool eof = false;
                const bool ok = decoder.next(slots_[index].data.get(), bytes, pts, eof);
                {
                    std::lock_guard<std::mutex> lock(mutex_);
                    if (cancel_) {
                        slots_[index].state = State::free;
                        return;
                    }
                    if (!ok || (!eof && (!std::isfinite(pts) || pts < 0))) {
                        std::fprintf(stderr, "Opening frame: %s\n", decoder.error.c_str());
                        slots_[index].state = State::free;
                        failed_ = true;
                        return;
                    }
                    if (eof) {
                        slots_[index].state = State::free;
                        eof_ = true;
                        return;
                    }
                    if (havePts_ && pts < lastPts_) {
                        slots_[index].state = State::free;
                        failed_ = true;
                        return;
                    }
                    // Media Foundation can expose a nonzero edit-list origin on this MP4.
                    if (!havePts_)
                        firstPts = pts;
                    havePts_ = true;
                    lastPts_ = pts;
                    slots_[index].pts = pts - firstPts;
                    duration_ = slots_[index].pts + 1. / 24.;
                    slots_[index].state = State::queued;
                    queue_[count_++] = index;
                }
            }
        } catch (...) {
            std::lock_guard<std::mutex> lock(mutex_);
            failed_ = true;
        }
    }
    bool havePts_ = false;
    double lastPts_ = 0, duration_ = 0;

  public:
    OpeningStream() = default;
    OpeningStream(const OpeningStream &) = delete;
    OpeningStream &operator=(const OpeningStream &) = delete;
    bool start(const std::filesystem::path &path) {
        stop();
        if (path.empty())
            return false;
        try {
            for (auto &s : slots_)
                if (!s.data)
                    s.data = std::make_unique<std::uint8_t[]>(bytes);
            {
                std::lock_guard<std::mutex> lock(mutex_);
                cancel_ = failed_ = eof_ = false;
                first_ = true;
                havePts_ = false;
                duration_ = lastPts_ = 0;
                count_ = 0;
                held_ = -1;
                for (auto &s : slots_)
                    s.state = State::free;
            }
            worker_ = std::thread(&OpeningStream::run, this, path);
            return true;
        } catch (...) {
            std::lock_guard<std::mutex> lock(mutex_);
            failed_ = true;
            return false;
        }
    }
    bool poll(double seconds, const std::uint8_t *&pixels) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (held_ >= 0) {
            slots_[held_].state = State::free;
            held_ = -1;
            changed_.notify_one();
        }
        pixels = nullptr;
        if (!std::isfinite(seconds) || seconds < 0 || !count_)
            return false;
        if (!first_ && slots_[queue_[0]].pts > seconds)
            return false;
        std::size_t chosen = 0;
        if (!first_)
            while (chosen + 1 < count_ && slots_[queue_[chosen + 1]].pts <= seconds)
                ++chosen;
        for (std::size_t i = 0; i < chosen; ++i)
            slots_[queue_[i]].state = State::free;
        held_ = queue_[chosen];
        slots_[held_].state = State::held;
        const auto consumed = chosen + 1;
        for (std::size_t i = consumed; i < count_; ++i)
            queue_[i - consumed] = queue_[i];
        count_ -= consumed;
        first_ = false;
        pixels = slots_[held_].data.get();
        changed_.notify_one();
        return true;
    }
    double duration() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return duration_;
    }
    bool failed() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return failed_;
    }
    bool ended() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return eof_ && count_ == 0;
    }
    void stop() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            cancel_ = true;
        }
        changed_.notify_all();
        if (worker_.joinable())
            worker_.join();
        std::lock_guard<std::mutex> lock(mutex_);
        for (auto &s : slots_) {
            s.state = State::free;
            s.data.reset();
        }
        count_ = 0;
        held_ = -1;
        eof_ = false;
    }
    ~OpeningStream() { stop(); }
};
