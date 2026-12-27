#pragma once

#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>

// Session scheduling only: no authority, renderer, wall-clock or transport.
class SessionClock {
public:
    enum class Kind { None, Command, Advance };
    struct Request { Kind kind; double seconds; };
    static constexpr double kMinAdvance = .032;
    static constexpr double kMaxAdvance = .15;

    // Transfer already measured simulation seconds exactly once, without
    // applying speed or unblocking the boundary.
    bool restorePausedBoundary(double debt) {
        if (used_ || restored_ || !paused_ || !std::isfinite(debt) || debt < 0)
            return false;
        backlog_ = debt;
        boundaryBlocked_ = true;
        restored_ = true;
        return true;
    }

    // Account for the interval that just ended before changing speed or pause.
    void frame(double wallSeconds) {
        if (!std::isfinite(wallSeconds) || wallSeconds < 0)
            throw std::invalid_argument("Invalid frame duration");
        used_ = true;
        const double added = paused_ ? 0 : wallSeconds * speed_;
        if (!std::isfinite(added) || !std::isfinite(backlog_ + added))
            throw std::overflow_error("Session clock overflow");
        backlog_ += added;
        frameAvailable_ = true;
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
        if (paused_ || boundaryBlocked_ || backlog_ < kMinAdvance) return {Kind::None, 0};
        reserved_ = std::min(kMaxAdvance, backlog_);
        // The authority advances in at most 20 ms steps and stops below
        // a nanosecond. Keep a tiny tail in the clock instead of asking the
        // authority to certify it across a campaign boundary. For example,
        // 0.060000000000000005 s leaves a residual after three steps.
        constexpr double stepsPerSecond = 50.;
        const double whole = std::floor(reserved_ * stepsPerSecond) / stepsPerSecond;
        const double rounding = 8 * std::numeric_limits<double>::epsilon() * reserved_;
        if (whole < reserved_ && reserved_ - whole <= rounding)
            reserved_ = whole;
        backlog_ -= reserved_;
        frameAvailable_ = false;
        pending_ = Kind::Advance;
        return {Kind::Advance, reserved_};
    }
    // Applied is the confirmed amount of the requested input interval, not
    // game elapsed: the authority may stop at a pause or another boundary.
    void completeAdvance(double applied) {
        if (pending_ != Kind::Advance) throw std::logic_error("No pending advance");
        if (!std::isfinite(applied) || applied < 0 || applied > reserved_)
            throw std::invalid_argument("Invalid confirmed advance");
        backlog_ += reserved_ - applied;
        if (applied < reserved_) boundaryBlocked_ = true;
        pending_ = Kind::None;
        reserved_ = 0;
        fault_ = false;
    }
    void completeCommand() {
        if (pending_ != Kind::Command) throw std::logic_error("No pending command");
        pending_ = Kind::None;
        fault_ = false;
    }
    // Call only after the owner has reconciled the cause of the boundary.
    void resumeBoundary() { boundaryBlocked_ = false; }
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
    double backlog() const { return backlog_; }
    bool pending() const { return pending_ != Kind::None; }
    bool commandQueued() const { return queued_; }
    bool paused() const { return paused_; }
    bool faulted() const { return fault_; }
    bool boundaryBlocked() const { return boundaryBlocked_; }
    int speed() const { return speed_; }

private:
    double backlog_ = 0, reserved_ = 0;
    int speed_ = 1;
    bool paused_ = false, queued_ = false, frameAvailable_ = false, fault_ = false, boundaryBlocked_ = false;
    Kind pending_ = Kind::None;
    bool used_ = false, restored_ = false;
};
