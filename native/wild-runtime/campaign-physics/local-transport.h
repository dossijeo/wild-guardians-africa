#pragma once
#include "frame-reader.h"
#include "frame-session.h"
#include <condition_variable>
#include <exception>
#include <functional>
#include <filesystem>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <thread>

namespace wild::campaign {
// Single-producer, single-consumer. The VM owns its handles on one thread.
// SessionOwner can still service pause and drain requests while JS is running.
// FrameReader and the input slot change hands only under the mailbox lock.
struct TransportWake {
    std::mutex mutex;
    std::condition_variable changed;
    bool visual = false;
    void request() {
        std::lock_guard lock(mutex);
        visual = true;
        changed.notify_one();
    }
};

template <class Session> class LocalTransport {
    enum class State { Idle, Requested, Complete, Failed };
    std::shared_ptr<TransportWake> wake_ = std::make_shared<TransportWake>();
    std::function<bool(Session &)> visualStep_;
    State state_ = State::Idle;
    bool stop_ = false;
    std::string command_;
    std::exception_ptr failure_;
    std::thread thread_;
    FrameReader reader_;
    using Landscape = std::shared_ptr<const WorldFrame>;
    Landscape (*capture_)(const Session &) = nullptr;
    // Keep the latest terrain attached across coalesced publications.
    Landscape terrain_;

    void serve(std::filesystem::path root) noexcept {
        try {
            Session engine(root, root.parent_path());
            for (;;) {
                {
                    std::unique_lock lock(wake_->mutex);
                    wake_->changed.wait(lock, [&] { return stop_ || state_ == State::Requested || wake_->visual; });
                    if (state_ != State::Requested) {
                        if (stop_) break;
                        wake_->visual = false;
                        lock.unlock();
                        // Campaign input always gets priority at tile boundaries.
                        if (visualStep_ && visualStep_(engine)) wake_->request();
                        continue;
                    }
                }
                // A request already handed to the VM is never replayed on retirement.
                const auto reply = engine.submit(command_);
                if (capture_) {
                    if (auto terrain = capture_(engine)) terrain_ = std::move(terrain);
                }
                reader_.reset();
                if (!reader_.append(reply.data(), reply.size()) || !reader_.ready())
                    throw std::runtime_error("Invalid campaign output frame");
                std::lock_guard lock(wake_->mutex);
                state_ = State::Complete;
            }
            engine.close();
        } catch (...) {
            std::lock_guard lock(wake_->mutex);
            failure_ = std::current_exception();
            state_ = State::Failed;
        }
    }

  public:
    FrameSession frames;
    void visualWork(std::shared_ptr<TransportWake> wake, std::function<bool(Session &)> step) {
        if (running() || !wake || !step) throw std::logic_error("Invalid visual work");
        wake_ = std::move(wake);
        visualStep_ = std::move(step);
    }
    LocalTransport() = default;
    explicit LocalTransport(Landscape (*capture)(const Session &)) : capture_(capture) {}
    LocalTransport(const LocalTransport &) = delete;
    LocalTransport &operator=(const LocalTransport &) = delete;
    ~LocalTransport() { close(); }
    void openAt(const std::filesystem::path &root) {
        close();
        thread_ = std::thread(&LocalTransport::serve, this, root);
    }
    bool running() const noexcept { return thread_.joinable(); }
    bool busy() {
        std::lock_guard lock(wake_->mutex);
        return state_ != State::Idle;
    }
    void send(std::string text) {
        if (!running() || text.empty() || text.size() > 96u * 1024 * 1024 ||
            text.find('\n') != std::string::npos)
            throw std::runtime_error("Invalid campaign request");
        {
            std::lock_guard lock(wake_->mutex);
            if (failure_)
                std::rethrow_exception(failure_);
            if (state_ != State::Idle)
                throw std::logic_error("Campaign request already pending");
            command_ = std::move(text);
            state_ = State::Requested;
        }
        wake_->changed.notify_one();
    }
    bool poll(std::string &response) {
        std::lock_guard lock(wake_->mutex);
        if (failure_)
            std::rethrow_exception(failure_);
        if (state_ != State::Complete)
            return false;
        reader_.swapJson(response);
        state_ = State::Idle;
        return true;
    }
    // Consume on SessionOwner before sending the next command.
    void decodeFrame(const nlohmann::json &reply) {
        if (!reply.contains("error"))
            frames.accept(reply, reader_.binary());
    }
    std::shared_ptr<const FrameBody> captureFrame(const nlohmann::json &reply) {
        if (reply.contains("error"))
            return {};
        decodeFrame(reply);
        return frames.publish(terrain_);
    }
    void close() noexcept {
        if (!running())
            return;
        {
            std::lock_guard lock(wake_->mutex);
            stop_ = true;
        }
        wake_->changed.notify_one();
        thread_.join();
        stop_ = false;
        state_ = State::Idle;
        failure_ = {};
        command_.clear();
        reader_.reset();
        frames = {};
        terrain_.reset();
    }
};
} // namespace wild::campaign
