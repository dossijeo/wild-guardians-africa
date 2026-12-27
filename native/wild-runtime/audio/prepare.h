#pragma once
#include "clip.h"
#include <condition_variable>
#include <mutex>
#include <optional>
#include <thread>

namespace wild::audio {
// Single consumer. Rapid skips replace the queued request and invalidate any
// in-flight result. Only destruction waits for the reader, never a scene cut.
class VoicePreparation {
    std::mutex mutex;
    std::condition_variable changed;
    std::filesystem::path pending;
    std::optional<Clip> ready;
    uint64_t generation = 0;
    bool stop = false;
    std::thread worker;

    void run() {
        std::unique_lock lock(mutex);
        for (;;) {
            changed.wait(lock, [&]{ return stop || !pending.empty(); });
            if (stop) return;
            const auto request = generation;
            std::filesystem::path path;
            path.swap(pending);
            lock.unlock();
            Clip clip;
            try { clip = decode(path, 90, true); }
            catch (const std::exception &) {} // Empty result keeps subtitles and timing available.
            lock.lock();
            if (request == generation) ready = std::move(clip);
        }
    }

  public:
    VoicePreparation() : worker([this]{ run(); }) {}
    ~VoicePreparation() {
        {
            std::lock_guard lock(mutex);
            stop = true;
        }
        changed.notify_one();
        worker.join();
    }
    void request(std::filesystem::path path) {
        {
            std::lock_guard lock(mutex);
            ++generation;
            ready.reset();
            pending = std::move(path);
        }
        changed.notify_one();
    }
    bool take(Clip &clip) {
        std::lock_guard lock(mutex);
        if (!ready) return false;
        clip = std::move(*ready);
        ready.reset();
        return true;
    }
};
} // namespace wild::audio
