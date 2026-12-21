#pragma once
#include "profile.h"
#include <chrono>
#include <condition_variable>
#include <future>
#include <mutex>
#include <thread>

// One I/O lane, one queued request at most. Worker code never touches SDL or the
// live profile. A cancelled request can finish reading but has no way to publish.
class CampaignLoader {
    using Draft = std::unique_ptr<PendingCampaign>;
    using Task = std::packaged_task<Draft()>;
    std::mutex mutex;
    std::condition_variable wake;
    bool stopping = false;
    Task queued;
    std::future<Draft> result;
    std::thread worker;

    void run() {
        for (;;) {
            Task current;
            {
                std::unique_lock lock(mutex);
                wake.wait(lock, [&] { return stopping || queued.valid(); });
                if (stopping)
                    return;
                current = std::move(queued);
            }
            current();
        }
    }

  public:
    enum class Source { New, Slot, Import };
    CampaignLoader() = default;
    ~CampaignLoader() {
        {
            std::lock_guard lock(mutex);
            stopping = true;
        }
        wake.notify_one();
        if (worker.joinable())
            worker.join();
    }
    void request(Profile profile, Source source, int biome, int culture, std::string slot,
                 std::filesystem::path file = {}) {
        Task task([=]() -> Draft {
            if (source == Source::New)
                return profile.prepareStart(biome, culture);
            if (source == Source::Import)
                return profile.prepareImport(file);
            return std::make_unique<PendingCampaign>(profile.load(slot));
        });
        if (!worker.joinable())
            worker = std::thread(&CampaignLoader::run, this);
        result = task.get_future();
        {
            std::lock_guard lock(mutex);
            queued = std::move(task);
        }
        wake.notify_one();
    }
    void cancel() {
        result = {};
        std::lock_guard lock(mutex);
        queued = {};
    }
    Draft poll() {
        if (result.valid() && result.wait_for(std::chrono::seconds(0)) == std::future_status::ready)
            return result.get();
        return {};
    }
};
