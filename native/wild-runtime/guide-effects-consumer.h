#pragma once
#include "session-command-adapter.h"
#include "response-effects.h"
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>

// Presentation-thread only. Every effects batch must be offered in queue order.
// The caller acknowledges ResponseEffects only after all other consumers succeed.
class GuideEffectsConsumer {
  public:
    enum class Offer { admitted, none, busy, rejected, closed };
    enum class Apply { applied, stale, duplicate, wrongSession, outOfOrder, unmatched, invalid, closed };

  private:
    struct Pending {
        std::uint64_t id;
        GuideRequest request;
    };
    std::uint64_t session_, last_ = 0;
    GuideQuery query_;
    std::optional<Pending> pending_;
    bool closed_ = false;

  public:
    explicit GuideEffectsConsumer(std::uint64_t session) : session_(session) {
        if (!session)
            throw std::invalid_argument("guide session");
    }
    void setTool(std::string tool) {
        if (!closed_)
            query_.setTool(std::move(tool));
    }
    void invalidate() {
        if (!closed_)
            query_.invalidate();
    }
    const std::optional<GuideTarget> &target() const { return query_.target(); }
    bool pending() const { return bool(pending_); }
    bool closed() const { return closed_; }
    // id is the caller's monotonic session-local command id. Admission false
    // releases GuideQuery immediately; it must not consume the command id.
    template <class Thread> Offer offer(Thread &thread, std::uint64_t id) {
        if (closed_)
            return Offer::closed;
        if (pending_)
            return Offer::busy;
        if (!id)
            return Offer::rejected;
        auto request = query_.begin();
        if (!request)
            return Offer::none;
        auto command = SessionCommandAdapter::guide(session_, id, *request);
        if (!command.command) {
            query_.cancel(*request);
            return Offer::rejected;
        }
        bool admitted = false;
        try {
            admitted = thread.command(id, command.command->payload);
        } catch (...) {
            query_.cancel(*request);
            throw;
        }
        if (!admitted) {
            query_.cancel(*request);
            return Offer::rejected;
        }
        pending_ = Pending{id, *request};
        return Offer::admitted;
    }
    Apply apply(const ResponseEffects::Batch &batch) {
        if (batch.session != session_)
            return Apply::wrongSession;
        if (batch.sequence == last_)
            return Apply::duplicate;
        if (batch.sequence < last_)
            return Apply::outOfOrder;
        if (closed_)
            return Apply::closed;
        if (!batch.events.is_array())
            return Apply::invalid;
        bool terminal = false, hasGuide = false, hasError = false;
        const nlohmann::json *value = nullptr;
        try {
            for (const auto &event : batch.events) {
                if (!event.is_object() || !event.contains("type") || !event.at("type").is_string())
                    return Apply::invalid;
                const auto type = event.at("type").get<std::string>();
                if (type == "sessionClosed")
                    terminal = true;
                if (type == "error")
                    hasError = true;
                if (type == "guide") {
                    if (hasGuide || !event.contains("value"))
                        return Apply::invalid;
                    hasGuide = true;
                    value = &event.at("value");
                }
            }
            if (batch.action == "tutorialGuide") {
                if (!pending_ || batch.requestId != "cmd:" + std::to_string(pending_->id))
                    return Apply::unmatched;
                if (hasGuide == hasError)
                    return Apply::invalid;
                const auto request = pending_->request;
                if (hasError) {
                    query_.cancel(request);
                    pending_.reset();
                    last_ = batch.sequence;
                    return Apply::applied;
                }
                const bool accepted = query_.complete(request, *value);
                pending_.reset();
                last_ = batch.sequence;
                return accepted ? Apply::applied : Apply::stale;
            }
            if (hasGuide)
                return Apply::invalid;
            if (terminal) {
                query_.reset();
                pending_.reset();
                closed_ = true;
            }
            last_ = batch.sequence;
            return Apply::applied;
        } catch (const nlohmann::json::exception &) {
            return Apply::invalid;
        }
    }
};
