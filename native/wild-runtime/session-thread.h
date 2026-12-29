#pragma once
#include "session-owner.h"
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <thread>

// The factory runs on the session thread and opens/configures its transport.
// A caller must keep this object alive, requestStop(), drain ResponseEffects,
// then call joinIfFinished(). Destruction is for final shutdown and joins.
template <class Transport> class SessionThread {
  public:
    enum class Phase { Starting, Running, Closing, Closed, Error };
    using ClockStatus = typename SessionOwner<Transport>::ClockStatus;
    struct Status {
        Phase phase;
        std::string error;
        size_t cancelledControls;
        bool clockAvailable;
        ClockStatus clock;
        std::chrono::steady_clock::time_point sampledAt;
        uint64_t clockRevision;
    };
    using Factory = std::function<std::unique_ptr<Transport>()>;
    SessionThread(Factory factory, VisualPublication &visual, ResponseEffects &effects, uint64_t session,
                  int initialSpeed = 1, bool initialPaused = false,
                  std::optional<double> initialBoundaryDebt = std::nullopt,
                  std::optional<ResponseEffects::Json> campaignStart = std::nullopt)
        : visual_(visual), effects_(effects), session_(session), speed_(validSpeed(initialSpeed)),
          paused_(campaignStart || initialPaused), initialBoundaryDebt_(initialBoundaryDebt),
          campaign_(campaignStart.has_value()),
          worker_([this, factory = std::move(factory), start = std::move(campaignStart)]() mutable {
              run(std::move(factory), std::move(start));
          }) {}
    void observeField(ResponseEffects::Json view) {
        std::lock_guard<std::mutex> l(mu_);
        wild::campaign::micro::queueObservation(field_,std::move(view));
    }
    SessionThread(const SessionThread &) = delete;
    SessionThread &operator=(const SessionThread &) = delete;
    ~SessionThread() {
        if (!worker_.joinable())
            return;
        {
            std::lock_guard<std::mutex> l(mu_);
            stop_ = true;
            joining_ = true;
        }
        cv_.notify_one();
        worker_.join();
    }
    bool pause(bool value) { return enqueue({Kind::Pause, value ? 1 : 0}); }
    bool automaticSpeed() { return enqueue({Kind::AutomaticSpeed, 0}); }
    bool speed(int value) {
        if (value != 1 && value != 2 && value != 5)
            return false;
        return enqueue({Kind::Speed, value});
    }
    bool save() { return enqueue({Kind::Save, 0}); }
    // At most one command waiting to be offered to the owner, with identity.
    bool command(uint64_t id, const ResponseEffects::Json &input) {
        if (!id || !SessionOwner<Transport>::acceptsCommand(input))
            return false;
        std::lock_guard<std::mutex> l(mu_);
        if (phase_ != Phase::Running || stop_ || drainStop_ || finished_ || commandSlot_ ||
            id <= lastCommandId_)
            return false;
        reserved_ = Reserved{id, input};
        commandSlot_ = true;
        lastCommandId_ = id;
        cv_.notify_one();
        return true;
    }
    bool resumeBoundary() { return enqueue({Kind::Resume, 0}); }
    void requestStop() {
        std::lock_guard<std::mutex> l(mu_);
        stop_ = true;
        cv_.notify_one();
    }
    // Graceful retirement: reject new work and wait on the owner thread for
    // the already-sent reply. Caller keeps draining effects and polls join.
    void requestDrainStop() {
        std::lock_guard<std::mutex> l(mu_);
        drainStop_ = true;
        cv_.notify_one();
    }
    void wake() { cv_.notify_one(); }
    Status status() const {
        std::lock_guard<std::mutex> l(mu_);
        return {phase_, error_, cancelled_, clockAvailable_, clock_, sampledAt_, clockRevision_};
    }
    bool joinIfFinished() {
        {
            std::lock_guard<std::mutex> l(mu_);
            if (!finished_)
                return false;
        }
        if (worker_.joinable())
            worker_.join();
        return true;
    }

  private:
    static int validSpeed(int n) {
        if (n != 1 && n != 2 && n != 5)
            throw std::invalid_argument("invalid speed");
        return n;
    }
    enum class Kind { Pause, Speed, AutomaticSpeed, Save, Resume };
    struct Control {
        Kind kind;
        int value;
    };
    struct Reserved {
        uint64_t id;
        ResponseEffects::Json input;
    };
    bool enqueue(Control c) {
        std::lock_guard<std::mutex> l(mu_);
        if ((campaign_ && phase_ == Phase::Starting) || stop_ || drainStop_ || finished_ ||
            phase_ == Phase::Closing || phase_ == Phase::Error || phase_ == Phase::Closed ||
            queue_.size() >= 16)
            return false;
        if (c.kind == Kind::Save) {
            if (commandSlot_)
                return false;
            commandSlot_ = true;
            legacyReserved_ = true;
        }
        queue_.push_back(c);
        cv_.notify_one();
        return true;
    }
    void phase(Phase p) {
        std::lock_guard<std::mutex> l(mu_);
        phase_ = p;
    }
    void run(Factory factory, std::optional<ResponseEffects::Json> start) noexcept {
        try {
            auto transport = factory();
            if (!transport)
                throw std::runtime_error("empty transport");
            SessionOwner<Transport> owner(*transport, visual_, effects_, session_);
            owner.speed(speed_);
            owner.paused(paused_);
            if (initialBoundaryDebt_ && !owner.restorePausedBoundary(*initialBoundaryDebt_)) {
                owner.close();
                throw std::invalid_argument("invalid paused boundary transfer");
            }
            if (start) {
                // No controls are admitted while opening. Only the initial reply
                // and the terminal can be outstanding, even without a reader.
                auto cancelStart = [&] {
                    owner.close();
                    if (owner.state() == SessionOwner<Transport>::State::Closing) {
                        effects_.reserveShutdownTail(session_);
                        owner.flush();
                        if (owner.state() != SessionOwner<Transport>::State::Closed)
                            throw std::runtime_error("campaign startup close failed");
                    }
                };
                try {
                    for (;;) {
                        {
                            std::lock_guard<std::mutex> l(mu_);
                            if (stop_ || drainStop_)
                                break;
                        }
                        if (owner.startCampaign(*start)) {
                            start.reset();
                            break;
                        }
                        std::unique_lock<std::mutex> l(mu_);
                        cv_.wait_for(l, std::chrono::milliseconds(2), [&] { return stop_ || drainStop_; });
                    }
                } catch (...) {
                    cancelStart();
                    throw;
                }
                if (start) {
                    cancelStart();
                    std::lock_guard<std::mutex> l(mu_);
                    phase_ = Phase::Closed;
                    finished_ = true;
                    return;
                }
            }
            ClockStatus lastClock{};
            bool haveClock = false;
            auto nextClockSample = std::chrono::steady_clock::time_point{};
            auto observe = [&](bool force = false) {
                const auto now = std::chrono::steady_clock::now();
                const auto next = owner.clockStatus();
                const bool changed = !haveClock || next.paused != lastClock.paused ||
                                     next.boundaryBlocked != lastClock.boundaryBlocked ||
                                     next.transportPending != lastClock.transportPending ||
                                     next.replyRetained != lastClock.replyRetained ||
                                     next.unknown != lastClock.unknown || next.speed != lastClock.speed
#ifdef WILD_VALIDATE_THREAD_CLOCK
                                     || next.saveQueuedDuringAdvance != lastClock.saveQueuedDuringAdvance
#endif
                                     ;
                if (force || changed || now >= nextClockSample) {
                    {
                        std::lock_guard<std::mutex> l(mu_);
                        clock_ = next;
                        clockAvailable_ = true;
                        sampledAt_ = now;
                        ++clockRevision_;
                    }
                    lastClock = next;
                    haveClock = true;
                    nextClockSample = now + std::chrono::milliseconds(50);
                }
            };
            observe(true);
            phase(Phase::Running);
            auto previous = std::chrono::steady_clock::now();
            bool closing = false, tail = false;
            auto close = [&] {
                std::optional<Reserved> pending;
                bool legacy = false;
                {
                    std::lock_guard<std::mutex> l(mu_);
                    phase_ = Phase::Closing;
                    stop_ = true;
                    cancelled_ += queue_.size();
                    queue_.clear();
                    pending = std::move(reserved_);
                    reserved_.reset();
                    legacy = legacyReserved_;
                    legacyReserved_ = false;
                }
                if (pending && !owner.cancelReserved(pending->id, pending->input))
                    throw std::runtime_error("reserved cancellation rejected");
                if (legacy && !owner.cancelLegacyReserved())
                    throw std::runtime_error("legacy cancellation rejected");
                closing = true;
                owner.close();
            };
            for (;;) {
                auto now = std::chrono::steady_clock::now();
                double dt = std::chrono::duration<double>(now - previous).count();
                previous = now;
                Control c{};
                bool has = false, stop = false, draining = false, joining = false;
                {
                    std::lock_guard<std::mutex> l(mu_);
                    stop = stop_;
                    draining = drainStop_;
                    joining = joining_;
                    if (!stop && !draining && field_) {
                        owner.observeField(std::move(*field_));
                        field_.reset();
                    }
                    // Capture the command and stop request under the same lock.
                    if (!stop && !draining && reserved_ && owner.command(reserved_->id, reserved_->input))
                        reserved_.reset();
                    if (!stop && !draining && !queue_.empty()) {
                        c = queue_.front();
                        has = true;
                    }
                }
                if (stop && !closing)
                    close();
                if (!closing && draining && !stop) {
                    owner.drainInFlight();
                    if (owner.state() == SessionOwner<Transport>::State::Unknown ||
                        (!owner.pending() && !owner.hasLocalReply()))
                        close();
                }
                if (!closing && !draining) {
                    // Committing a request races retirement under one lock. A
                    // committed operation is sent and drained even if retirement
                    // starts during serialization. Never hold mu_ over pipe I/O.
                    owner.step(dt, !has, [&](auto take) {
                        std::lock_guard<std::mutex> l(mu_);
                        if (stop_ || drainStop_)
                            return SessionClock::Request{SessionClock::Kind::None, 0};
                        return take();
                    });
                    if (owner.state() == SessionOwner<Transport>::State::Unknown)
                        close();
                    else {
                        std::lock_guard<std::mutex> l(mu_);
                        if (!reserved_ && !legacyReserved_ && !owner.hasQueuedCommand())
                            commandSlot_ = false;
                    }
                }
                if (closing && joining && !tail) {
                    effects_.reserveShutdownTail(session_);
                    tail = true;
                }
                if (has && !closing) {
                    bool accepted = true;
                    switch (c.kind) {
                    case Kind::Pause:
                        owner.paused(c.value != 0);
                        break;
                    case Kind::Speed:
                        owner.speed(c.value);
                        break;
                    case Kind::AutomaticSpeed:
                        owner.automaticSpeed();
                        break;
                    case Kind::Save:
                        accepted = owner.save();
                        break;
                    case Kind::Resume:
                        owner.resumeBoundary();
                        break;
                    }
                    if (accepted) {
                        std::lock_guard<std::mutex> l(mu_);
                        if (c.kind == Kind::Save)
                            legacyReserved_ = false;
                        queue_.pop_front();
                    }
                }
                if (closing) {
                    owner.flush();
                    observe(owner.state() == SessionOwner<Transport>::State::Closed);
                    if (owner.state() == SessionOwner<Transport>::State::Closed) {
                        if (owner.faulted()) {
                            std::lock_guard<std::mutex> l(mu_);
                            error_ = "unknown outcome";
                            phase_ = Phase::Error;
                        } else
                            phase(Phase::Closed);
                        break;
                    }
                }
                if (!closing)
                    observe();
                std::unique_lock<std::mutex> l(mu_);
                cv_.wait_for(l, std::chrono::milliseconds(2));
            }
        } catch (const std::exception &e) {
            std::lock_guard<std::mutex> l(mu_);
            error_ = e.what();
            phase_ = Phase::Error;
        } catch (...) {
            std::lock_guard<std::mutex> l(mu_);
            error_ = "unknown exception";
            phase_ = Phase::Error;
        }
        {
            std::lock_guard<std::mutex> l(mu_);
            cancelled_ += queue_.size();
            queue_.clear();
            finished_ = true;
        }
        cv_.notify_all();
    }
    VisualPublication &visual_;
    ResponseEffects &effects_;
    uint64_t session_;
    int speed_;
    bool paused_;
    std::optional<double> initialBoundaryDebt_;
    const bool campaign_;
    std::optional<ResponseEffects::Json> field_;
    mutable std::mutex mu_;
    std::condition_variable cv_;
    std::deque<Control> queue_;
    std::optional<Reserved> reserved_;
    Phase phase_ = Phase::Starting;
    std::string error_;
    size_t cancelled_ = 0;
    bool stop_ = false, drainStop_ = false, finished_ = false, joining_ = false;
    bool commandSlot_ = false, legacyReserved_ = false;
    uint64_t lastCommandId_ = 0;
    bool clockAvailable_ = false;
    ClockStatus clock_{};
    std::chrono::steady_clock::time_point sampledAt_{};
    uint64_t clockRevision_ = 0;
    std::thread worker_;
};
