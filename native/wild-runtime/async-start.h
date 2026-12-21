#pragma once
#include <chrono>
#include <condition_variable>
#include <exception>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <thread>
#include <utility>

// One owner at a time: worker owns the resource until poll() returns ready; no handles are
// used concurrently. cancel() only signals; call shutdown() before SDL_Quit.
template <class T> class AsyncStart {
  public:
    enum class State { idle, pending, ready, cancelled, failed };
    struct Result {
        State state = State::idle;
        std::unique_ptr<T> value;
        std::string error;
    };

  private:
    std::mutex mutex_;
    std::condition_variable cv_;
    std::thread worker_;
    bool active_ = false, ready_ = false, done_ = false, cancel_ = false, taken_ = false;
    std::unique_ptr<T> value_;
    std::string error_;
    void reap() {
        if (worker_.joinable())
            worker_.join();
    }

  public:
    AsyncStart() = default;
    AsyncStart(const AsyncStart &) = delete;
    AsyncStart &operator=(const AsyncStart &) = delete;
    ~AsyncStart() { shutdown(); }
    void shutdown() {
        cancel();
        reap();
    }
    template <class Factory> bool start(Factory factory) {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (active_ && !done_)
                return false;
        }
        reap();
        {
            std::lock_guard<std::mutex> lock(mutex_);
            active_ = true;
            ready_ = done_ = cancel_ = taken_ = false;
            value_.reset();
            error_.clear();
        }
        try {
            worker_ = std::thread([this, factory = std::move(factory)]() mutable {
                std::unique_ptr<T> result;
                std::string error;
                try {
                    result = factory();
                    if (!result)
                        throw std::runtime_error("empty start result");
                } catch (const std::exception &e) {
                    error = e.what();
                    if (error.empty())
                        error = "start failed";
                } catch (...) {
                    error = "unknown start failure";
                }
                {
                    std::unique_lock<std::mutex> lock(mutex_);
                    if (!cancel_ && !error.empty()) {
                        error_ = std::move(error);
                        done_ = true;
                        return;
                    }
                    if (!cancel_) {
                        value_ = std::move(result);
                        ready_ = true;
                        cv_.wait(lock, [this] { return cancel_ || taken_; });
                        result = std::move(value_);
                    }
                }
                // Cancellation cleanup stays on the worker, outside the lock.
                result.reset();
                {
                    std::lock_guard<std::mutex> lock(mutex_);
                    done_ = true;
                }
            });
        } catch (...) {
            std::lock_guard<std::mutex> lock(mutex_);
            active_ = false;
            done_ = true;
            throw;
        }
        return true;
    }
    void cancel() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (active_)
                cancel_ = true;
        }
        cv_.notify_one();
    }
    Result poll() {
        std::unique_lock<std::mutex> lock(mutex_);
        if (!active_)
            return {};
        if (ready_ && !cancel_ && !taken_) {
            taken_ = true;
            Result r{State::ready, std::move(value_), {}};
            lock.unlock();
            cv_.notify_one();
            return r;
        }
        if (!done_)
            return {State::pending, nullptr, {}};
        Result r{cancel_ ? State::cancelled : (error_.empty() ? State::idle : State::failed), nullptr,
                 std::move(error_)};
        active_ = false;
        lock.unlock();
        reap();
        return r;
    }
};
