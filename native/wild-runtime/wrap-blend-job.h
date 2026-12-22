#pragma once
#include "gameplay-music-wrap.h"
#include <condition_variable>
#include <functional>
#include <mutex>
#include <optional>
#include <string>
#include <thread>
#include <utility>

// One finite CPU job; no SDL calls, decoding, or application state on this worker.
class WrapBlendJob {
  public:
    using Renderer =
        std::function<std::vector<int16_t>(const std::vector<int16_t> &, const std::vector<int16_t> &)>;
    struct Result {
        uint64_t session, ticket;
        std::vector<int16_t> pcm;
        std::string error;
    };
    explicit WrapBlendJob(Renderer renderer = gameplay_wrap::blend) : renderer_(std::move(renderer)) {
        if (!renderer_)
            throw std::invalid_argument("missing renderer");
        thread_ = std::thread([this] { run(); });
    }
    ~WrapBlendJob() { shutdown(); }
    WrapBlendJob(const WrapBlendJob &) = delete;
    WrapBlendJob &operator=(const WrapBlendJob &) = delete;
    bool begin(uint64_t session) {
        std::lock_guard<std::mutex> l(mu_);
        if (stopping_ || !session || session <= lastSession_)
            return false;
        lastSession_ = session;
        session_ = session;
        ++generation_;
        ready_.reset();
        return true;
    }
    // Ownership moves to worker. One active job; retry after it retires, never queue unbounded work.
    uint64_t submit(uint64_t session, std::vector<int16_t> tail, std::vector<int16_t> head) {
        std::lock_guard<std::mutex> l(mu_);
        if (stopping_ || session_ != session || !session || busy_ || tail.empty() ||
            tail.size() != head.size() || tail.size() % 2 || tail.size() > gameplay_wrap::maxFade * 2)
            return 0;
        const auto ticket = ++ticket_;
        job_ = Job{session, ticket, generation_, std::move(tail), std::move(head)};
        busy_ = true;
        ready_.reset();
        cv_.notify_one();
        return ticket;
    }
    std::optional<Result> take() {
        std::lock_guard<std::mutex> l(mu_);
        auto out = std::move(ready_);
        ready_.reset();
        return out;
    }
    void retire(uint64_t session) {
        std::lock_guard<std::mutex> l(mu_);
        if (session_ == session) {
            session_ = 0;
            ++generation_;
            ready_.reset();
        }
    }
    // Final join only; worker performs finite CPU work and no I/O.
    void shutdown() {
        {
            std::lock_guard<std::mutex> l(mu_);
            stopping_ = true;
            session_ = 0;
            ++generation_;
            ready_.reset();
        }
        cv_.notify_all();
        if (thread_.joinable())
            thread_.join();
    }

  private:
    struct Job {
        uint64_t session, ticket, generation;
        std::vector<int16_t> tail, head;
    };
    void run() {
        for (;;) {
            Job j;
            {
                std::unique_lock<std::mutex> l(mu_);
                cv_.wait(l, [&] { return stopping_ || job_.has_value(); });
                if (stopping_)
                    return;
                j = std::move(*job_);
                job_.reset();
            }
            Result r{j.session, j.ticket, {}, {}};
            try {
                r.pcm = renderer_(j.tail, j.head);
                if (r.pcm.size() != j.tail.size())
                    throw std::runtime_error("incomplete fade");
            } catch (const std::exception &e) {
                r.pcm.clear();
                r.error = std::string(e.what()).substr(0, 512);
            } catch (...) {
                r.pcm.clear();
                r.error = "unknown fade error";
            }
            {
                std::lock_guard<std::mutex> l(mu_);
                busy_ = false;
                if (!stopping_ && session_ == j.session && generation_ == j.generation)
                    ready_ = std::move(r);
            }
        }
    }
    Renderer renderer_;
    std::mutex mu_;
    std::condition_variable cv_;
    std::thread thread_;
    bool stopping_ = false, busy_ = false;
    uint64_t session_ = 0, lastSession_ = 0, generation_ = 0, ticket_ = 0;
    std::optional<Job> job_;
    std::optional<Result> ready_;
};
