#pragma once

#include <algorithm>
#include <cmath>
#include "simulation-time.h"
#include <stdexcept>

// Session scheduling only: no authority, renderer, wall-clock or transport.
class SessionClock {
public:
    enum class Kind { None, Command, Advance };
    using Tick = wild::simtime::Tick;
    struct Request { Kind kind; double seconds; Tick micros = 0; };
    static constexpr Tick minAdvance = 32'000, maxAdvance = 150'000;
    static constexpr double kMinAdvance = wild::simtime::seconds(minAdvance);
    static constexpr double kMaxAdvance = wild::simtime::seconds(maxAdvance);

    // Transfer already measured simulation seconds exactly once, without
    // applying speed or unblocking the boundary.
    bool restorePausedBoundary(double debt) {
        if (used_ || restored_ || !paused_ || !std::isfinite(debt) || debt < 0)
            return false;
        if (debt > wild::simtime::seconds(wild::simtime::limit)) return false;
        add(debt);
        boundaryBlocked_ = true;
        restored_ = true;
        return true;
    }

    // Account for the interval that just ended before changing speed or pause.
    void frame(double wallSeconds) {
        if (!std::isfinite(wallSeconds) || wallSeconds < 0)
            throw std::invalid_argument("Invalid frame duration");
        used_ = true;
        if (!paused_) add(wallSeconds, false, speed_);
        frameAvailable_ = true;
    }
    // Only the elapsed balance can differ between these two readings of
    // the same outstanding request. Keep pause, queued input and ownership.
    void settleWait(const SessionClock &alternate) {
        if (pending_ != Kind::Advance || alternate.pending_ != pending_ ||
            reserved_ != alternate.reserved_ || fault_ || alternate.fault_)
            throw std::logic_error("Mismatched advance clocks");
        backlog_ = alternate.backlog_;
        nanos_ = alternate.nanos_;
        fraction_ = alternate.fraction_;
    }
    void setSpeed(int value) {
        if (value != 1 && value != 2 && value != 5)
            throw std::invalid_argument("Unsupported speed");
        speed_ = value;
    }
    void setPaused(bool value) { paused_ = value; }
    bool queueCommand() {
        used_ = true;
        if (queued_ || fault_) return false;
        queued_ = true;
        return true;
    }
    Request take() {
        if (!frameAvailable_ || pending_ != Kind::None || fault_)
            return {Kind::None, 0};
        if (queued_) {
            queued_ = false;
            frameAvailable_ = false;
            pending_ = Kind::Command;
            return {Kind::Command, 0};
        }
        if (paused_ || boundaryBlocked_ || backlog_ < minAdvance) return {Kind::None, 0};
        reserved_ = std::min(maxAdvance, backlog_);
        backlog_ -= reserved_;
        frameAvailable_ = false;
        pending_ = Kind::Advance;
        return {Kind::Advance, wild::simtime::seconds(reserved_), reserved_};
    }
    // Applied is the confirmed amount of the requested input interval, not
    // game elapsed: the authority may stop at a pause or another boundary.
    void confirmMicros(Tick applied) {
        if (pending_ != Kind::Advance) throw std::logic_error("No pending advance");
        if (applied < 0 || applied > reserved_) throw std::invalid_argument("Invalid confirmed advance");
        backlog_ += reserved_ - applied;
        finishAdvance(applied < reserved_);
    }
    void completeAdvance(double applied) {
        using namespace wild::simtime;
        if (pending_ != Kind::Advance) throw std::logic_error("No pending advance");
        if (!(applied >= 0 && applied <= seconds(reserved_)))
            throw std::invalid_argument("Invalid confirmed advance");
        const auto us = ticks(applied);
        if (seconds(us) == applied) return confirmMicros(us);
        // A legacy authority can stop between ticks. Preserve its exact
        // remainder and keep the boundary blocked even for a one-ULP cut.
        add(seconds(reserved_) - applied, true);
        finishAdvance(true);
    }
    void completeCommand() {
        if (pending_ != Kind::Command) throw std::logic_error("No pending command");
        pending_ = Kind::None;
        fault_ = false;
    }
    // Call only after the owner has reconciled the cause of the boundary.
    void resumeBoundary() { boundaryBlocked_ = false; }
    // Called after the authority has confirmed a construction stop. Drop
    // unspent time only. Commands, manual pause and in-flight work survive.
    void discardUnspentTime() {
        backlog_ = nanos_ = 0;
        fraction_ = 0;
    }
    // A transport failure with unknown execution is not retried automatically.
    void markUnknown() {
        if (pending_ == Kind::None) throw std::logic_error("No pending request");
        fault_ = true;
    }
    // Resolve only with external evidence that no part was executed.
    void resolveNotExecuted() {
        if (!fault_ || pending_ == Kind::None) throw std::logic_error("No unknown request");
        if (pending_ == Kind::Advance) backlog_ += reserved_;
        pending_ = Kind::None; reserved_ = 0; fault_ = false;
    }
    double backlog() const { return wild::simtime::seconds(backlog_) + nanos_ / 1e9 + fraction_; }
    Tick backlogMicros() const { return backlog_; }
    bool pending() const { return pending_ != Kind::None; }
    bool commandQueued() const { return queued_; }
    bool paused() const { return paused_; }
    bool faulted() const { return fault_; }
    bool boundaryBlocked() const { return boundaryBlocked_; }
    int speed() const { return speed_; }

private:
    // Only wall-time samples and legacy receipts carry fractions. Never
    // multiply an existing remainder on a speed change or on restoration.
    void add(double amount, bool returning = false, int scale = 1) {
        using namespace wild::simtime;
        if (!(amount <= seconds(limit) / scale)) throw std::overflow_error("Session clock overflow");
        // Preserve the clock source's integer nanoseconds before scaling.
        // Old transports may also report a genuine sub-nanosecond boundary.
        const Tick canonical = ticks(amount);
        const bool wholeTicks = seconds(canonical) == amount;
        Tick ns = wholeTicks ? canonical * 1000 : std::llround(amount * 1e9);
        if (!wholeTicks && double(ns) / 1e9 > amount) --ns;
        double rest = fraction_ + (wholeTicks ? 0. : (amount - double(ns) / 1e9) * scale);
        ns = ns * scale + nanos_;
        const auto extra = static_cast<Tick>(rest * 1e9);
        ns += extra;
        rest -= double(extra) / 1e9;
        const auto next = plus(backlog_, ns / 1000);
        if (!returning) plus(next, reserved_);
        backlog_ = next;
        nanos_ = ns % 1000;
        fraction_ = rest;
    }
    void finishAdvance(bool partial) {
        if (partial) boundaryBlocked_ = true;
        pending_ = Kind::None;
        reserved_ = 0;
        fault_ = false;
    }
    Tick backlog_ = 0, reserved_ = 0, nanos_ = 0;
    double fraction_ = 0;
    int speed_ = 1;
    bool paused_ = false, queued_ = false, frameAvailable_ = false, fault_ = false, boundaryBlocked_ = false;
    Kind pending_ = Kind::None;
    bool used_ = false, restored_ = false;
};
