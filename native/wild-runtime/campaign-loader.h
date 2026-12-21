#pragma once
#include "profile.h"
#include <chrono>
#include <condition_variable>
#include <future>
#include <mutex>
#include <thread>

// One I/O lane, one queued request at most. Tasks may prepare independent resources but never
// touch the live profile or renderer. A cancelled request can finish reading but has no way to publish.
template <class Draft> class BackgroundJob {
  protected:
    using Task = std::packaged_task<Draft()>;

  private:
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
    BackgroundJob() = default;
    ~BackgroundJob() { shutdown(); }
    void shutdown() {
        {
            std::lock_guard lock(mutex);
            stopping = true;
        }
        wake.notify_one();
        if (worker.joinable())
            worker.join();
    }
    void start(Task task) {
        if (!worker.joinable())
            worker = std::thread(&BackgroundJob::run, this);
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
class CampaignLoader : public BackgroundJob<std::unique_ptr<PendingCampaign>> {
    using Draft = std::unique_ptr<PendingCampaign>;

  public:
    enum class Source { New, Village, Slot, Import };
    void request(Profile profile, Source source, int biome, int culture, std::string slot,
                 std::filesystem::path file = {}) {
        start(Task([=]() -> Draft {
            if (source == Source::New || source == Source::Village)
                return profile.prepareStart(biome, culture, source == Source::Village);
            if (source == Source::Import)
                return profile.prepareImport(file);
            return std::make_unique<PendingCampaign>(profile.load(slot));
        }));
    }
};
