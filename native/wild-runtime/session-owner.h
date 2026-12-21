#pragma once
#include "session-clock.h"
#include "visual-publication.h"
#include "response-effects.h"
#include <cmath>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <thread>

// Construct and call every method on the session's dedicated owner thread.
// Transport must expose nonblocking send(string), poll(string&) and bounded close().
// The UI exchanges commands with that thread separately; it never touches transport.
template <class Transport> class SessionOwner {
  public:
    using Json = ResponseEffects::Json;
    enum class State { Running, Unknown, Closing, Closed };
    SessionOwner(Transport &t, VisualPublication &v, ResponseEffects &e, uint64_t session)
        : transport_(t), visual_(v), effects_(e), session_(session), owner_(std::this_thread::get_id()) {
        if (!visual_.begin(session_))
            throw std::runtime_error("visual session begin rejected");
        if (!effects_.begin(session_)) {
            visual_.close(session_);
            throw std::runtime_error("effects session begin rejected");
        }
    }
    SessionOwner(const SessionOwner &) = delete;
    SessionOwner &operator=(const SessionOwner &) = delete;
    bool boundaryBlocked() const {
        checkThread();
        return clock_.boundaryBlocked();
    }
    void resumeBoundary() {
        checkThread();
        clock_.resumeBoundary();
    }
    void speed(int n) {
        checkThread();
        clock_.setSpeed(n);
    }
    void paused(bool p) {
        checkThread();
        clock_.setPaused(p);
    }
    bool save() {
        checkThread();
        if (state_ != State::Running || saveQueued_)
            return false;
        if (!clock_.queueCommand())
            return false;
        saveQueued_ = true;
        return true;
    }
    void step(double dt) {
        checkThread();
        if (state_ != State::Running)
            return;
        try {
            clock_.frame(clock_.boundaryBlocked() ? 0 : dt);
            if (local_) {
                flush();
                if (local_ || state_ != State::Running)
                    return;
            }
            if (clock_.pending()) {
                std::string raw;
                if (!transport_.poll(raw))
                    return;
                raw_ = std::move(raw);
                local_ = Json::parse(raw_);
                flush();
                if (local_ || state_ != State::Running)
                    return;
            }
            auto next = clock_.take();
            if (next.kind == SessionClock::Kind::None)
                return;
            ++requestId_;
            sentSeconds_ = next.seconds;
            action_ = next.kind == SessionClock::Kind::Advance ? "advance" : "save";
            Json request = {{"action", action_}};
            if (action_ == "advance") {
                request["seconds"] = sentSeconds_;
                request["requestId"] = requestId_;
            } else
                saveQueued_ = false;
            transport_.send(request.dump());
        } catch (...) {
            unknown();
        }
    }
    // Retry local queue admission only. Never resend an uncertain request.
    void flush() {
        checkThread();
        if (state_ == State::Unknown || state_ == State::Closed)
            return;
        if (!local_) {
            if (state_ == State::Closing)
                finish();
            return;
        }
        try {
            bool bad = local_->contains("error");
            double applied = 0;
            if (action_ == "advance" && !bad) {
                if (local_->contains("advanceUnconfirmed") || !local_->contains("advanceAck"))
                    bad = true;
                else {
                    const auto &ack = local_->at("advanceAck");
                    if (!ack.at("requestId").is_number_integer() ||
                        ack.at("requestId").get<uint64_t>() != requestId_)
                        bad = true;
                    else {
                        applied = ack.at("inputSecondsConsumed").get<double>();
                        if (!std::isfinite(applied) || applied < 0 || applied > sentSeconds_)
                            bad = true;
                    }
                }
            }
            // A malformed acknowledgement is preserved for diagnosis, not published as success.
            if (bad && action_ == "advance" && !local_->contains("error") &&
                !local_->contains("advanceUnconfirmed")) {
                unknown();
                return;
            }
            // The replaceable view cannot carry save data, cues or command results.
            auto status =
                effects_.submit(session_, sequence_ + 1, std::to_string(requestId_), action_, *local_);
            if (status == ResponseEffects::Status::full)
                return;
            if (status != ResponseEffects::Status::accepted) {
                unknown();
                return;
            }
            ++sequence_;
            Json view = std::move(*local_);
            local_.reset();
            raw_.clear();
            if (!bad) {
                for (auto field :
                     {"save", "cues", "note", "tutorial", "guide", "advanceAck", "advanceUnconfirmed"})
                    view.erase(field);
                if (!visual_.publish(session_, sequence_, view.dump())) {
                    unknown();
                    return;
                }
                if (action_ == "advance")
                    clock_.completeAdvance(applied);
                else
                    clock_.completeCommand();
            } else
                unknown();
            if (state_ == State::Closing)
                finish();
        } catch (...) {
            unknown();
        }
    }
    // No waiting for a response. An outstanding request is uncertain; a local
    // reply blocked by effects remains available for a later flush on this thread.
    void close() {
        checkThread();
        if (state_ == State::Closed || state_ == State::Closing)
            return;
        if (clock_.pending() && !local_)
            unknown();
        // An invalid reply cannot be admitted. Keep raw_ available for diagnosis.
        if (state_ == State::Unknown)
            local_.reset();
        transport_.close();
        state_ = State::Closing;
        if (!local_)
            finish();
    }
    State state() const {
        checkThread();
        return state_;
    }
    bool hasLocalReply() const {
        checkThread();
        return local_.has_value();
    }
    std::string retainedReply() const {
        checkThread();
        return raw_;
    }
    double backlog() const {
        checkThread();
        return clock_.backlog();
    }
    bool pending() const {
        checkThread();
        return clock_.pending();
    }
    bool faulted() const {
        checkThread();
        return clock_.faulted();
    }

  private:
    void checkThread() const {
        if (std::this_thread::get_id() != owner_)
            throw std::logic_error("not session owner");
    }
    // While Closing, keep flushing on the owner thread as the reader drains.
    void finish() {
        // A queued save has not touched the pipe. Report cancellation separately
        // from the unknown outcome of any request already in flight.
        if (saveQueued_) {
            auto cancelled = effects_.submit(session_, sequence_ + 1, std::to_string(requestId_ + 1), "save",
                                             Json{{"error", "session-closed-before-send"}});
            if (cancelled == ResponseEffects::Status::full)
                return;
            if (cancelled != ResponseEffects::Status::accepted)
                throw std::runtime_error("save cancellation rejected");
            ++sequence_;
            saveQueued_ = false;
        }
        auto r = effects_.finish(session_, sequence_ + 1, "close", failed_ ? "unknown" : "normal");
        if (r == ResponseEffects::Status::full)
            return;
        if (r != ResponseEffects::Status::accepted)
            throw std::runtime_error("session terminal rejected");
        visual_.close(session_);
        state_ = State::Closed;
    }
    void unknown() {
        failed_ = true;
        if (clock_.pending() && !clock_.faulted())
            clock_.markUnknown();
        if (state_ != State::Closing)
            state_ = State::Unknown;
    }
    Transport &transport_;
    VisualPublication &visual_;
    ResponseEffects &effects_;
    uint64_t session_, sequence_ = 0, requestId_ = 0;
    std::thread::id owner_;
    SessionClock clock_;
    State state_ = State::Running;
    std::string action_, raw_;
    std::optional<Json> local_;
    double sentSeconds_ = 0;
    bool saveQueued_ = false, failed_ = false;
};
