#pragma once
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <utility>

namespace wild::campaign {
struct FrameBody;
}

// Single producer; reader retains at most one returned Pair. Only visual
// snapshots belong here: ordered commands, events and errors need another lane.
class VisualPublication {
  public:
    struct Snapshot {
        std::uint64_t session, sequence;
        std::string payload;
        std::shared_ptr<const wild::campaign::FrameBody> body{};
    };
    struct Pair {
        std::uint64_t session;
        std::shared_ptr<const Snapshot> previous, latest;
    };
    using View = std::shared_ptr<const Pair>;

    bool begin(std::uint64_t session) {
        std::lock_guard<std::mutex> lock(mu_);
        if (open_ || !session || session <= session_)
            return false;
        session_ = session;
        open_ = true;
        current_.reset();
        lastSequence_ = 0;
        return true;
    }
    bool publish(std::uint64_t session, std::uint64_t sequence, std::string payload,
                 std::shared_ptr<const wild::campaign::FrameBody> body = {}) {
        std::lock_guard<std::mutex> lock(mu_);
        if (!open_ || session != session_ || !sequence || sequence <= lastSequence_)
            return false;
        auto item = std::make_shared<const Snapshot>(
            Snapshot{session, sequence, std::move(payload), std::move(body)});
        auto previous = current_ ? current_->latest : nullptr;
        current_ = std::make_shared<const Pair>(Pair{session, std::move(previous), std::move(item)});
        lastSequence_ = sequence;
        return true;
    }
    View read(std::uint64_t session) const {
        std::lock_guard<std::mutex> lock(mu_);
        return session == session_ ? current_ : nullptr;
    }
    // Close prevents publication but leaves the final pair available to read.
    bool close(std::uint64_t session) {
        std::lock_guard<std::mutex> lock(mu_);
        if (!open_ || session != session_)
            return false;
        open_ = false;
        return true;
    }
    // Recheck before presenting an acquired pair after a session transition.
    bool isCurrent(const View &view) const {
        std::lock_guard<std::mutex> lock(mu_);
        return view && view->session == session_;
    }

  private:
    mutable std::mutex mu_;
    std::uint64_t session_ = 0, lastSequence_ = 0;
    bool open_ = false;
    View current_;
};
