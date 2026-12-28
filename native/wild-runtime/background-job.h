#pragma once
#include <chrono>
#include <condition_variable>
#include <future>
#include <mutex>
#include <stdexcept>
#include <thread>
#include <utility>

// One worker with at most one waiting request. Only the owner thread submits
// or cancels work. A discarded future never cancels a task already in progress.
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


    std::future<Draft> submit(Task task, bool replace) {
        auto future = task.get_future();
        {
            std::lock_guard lock(mutex);
            if (stopping || worker.get_id() == std::this_thread::get_id())
                throw std::logic_error("Invalid job submission");
            if (queued.valid() && !replace)
                throw std::logic_error("Job queue is full");
            if (!worker.joinable())
                worker = std::thread(&BackgroundJob::run, this);
            queued.swap(task);
        }
        wake.notify_one();
        return future;
    }

  public:
    BackgroundJob() = default;
    ~BackgroundJob() { shutdown(); }
    void shutdown() {
        {
            Task dropped;
            std::lock_guard lock(mutex);
            if (stopping)
                return;
            if (worker.get_id() == std::this_thread::get_id())
                throw std::logic_error("Cannot join own worker");
            stopping = true;
            queued.swap(dropped);
        }
        wake.notify_one();
        if (worker.joinable())
            worker.join();
    }
    // A dispatch owner holds its own futures. Never replace a pending upload.
    std::future<Draft> dispatch(Task task) { return submit(std::move(task), false); }

    // Readers instead use start/poll. Only their latest request matters.
    void start(Task task) { result = submit(std::move(task), true); }
    void cancel() {
        result = {};
        Task dropped;
        std::lock_guard lock(mutex);
        queued.swap(dropped);
    }
    Draft poll() {
        if (result.valid() && result.wait_for(std::chrono::seconds(0)) == std::future_status::ready)
            return result.get();
        return {};
    }
};
