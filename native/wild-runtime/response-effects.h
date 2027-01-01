#pragma once
#include <json.hpp>
#include "effects-trace.h"
#include <cstddef>
#include <cstdint>
#include <deque>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>

// Only the session owner calls submit(). The consumer owns a returned batch
// until all its effects are handled. This is not a visual snapshot channel.
class ResponseEffects {
  public:
    using Json = nlohmann::json;
    enum class Status { accepted, full, oversize, wrongSession, stale, gap, invalid, closed };
    struct Batch {
        std::uint64_t session;
        std::string requestId, action;
        std::uint64_t sequence = 0;
        Json events = Json::array();
        std::size_t bytes = 0;
        bool compactableAdvance = false;
    };

  private:
    mutable std::mutex mutex_;
    const std::size_t maxBatches_, maxBytes_;
    const bool compactPureAdvances_;
    std::deque<Batch> queue_;
    std::size_t bytes_ = 0, inFlightBytes_ = 0;
    std::uint64_t inFlightSeq_ = 0;
    std::uint64_t session_ = 0;
    std::uint64_t last_ = 0;
    bool closed_ = true;
    unsigned shutdownSlots_ = 0;
    bool shutdownReserved_ = false;
    Json previous_ = Json::object();
    std::unique_ptr<EffectsTrace> trace_;
    bool traceFull_ = false;
    void trace(const char* what, std::uint64_t seq) noexcept {
        if (trace_) trace_->note(what, seq, queue_.size() + (inFlightSeq_ ? 1u : 0u), bytes_, maxBatches_, maxBytes_);
    }
    void traceAccepted(std::uint64_t seq) noexcept {
        if (traceFull_) { trace("resumed", seq); traceFull_ = false; }
    }

  public:
    explicit ResponseEffects(std::size_t maxBatches = 64, std::size_t maxBytes = 4u * 1024u * 1024u,
                             bool compactPureAdvances = false)
        : maxBatches_(maxBatches), maxBytes_(maxBytes), compactPureAdvances_(compactPureAdvances) {
        if (!maxBatches || !maxBytes)
            throw std::invalid_argument("invalid capacity");
    }
    bool compactPureAdvances() const noexcept { return compactPureAdvances_; }
    // Install once before starting the producer; write only after it joins.
    void enableTrace(std::string path, uint64_t (*clock)()) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!clock || trace_ || !closed_) throw std::invalid_argument("invalid effects trace");
        trace_ = std::make_unique<EffectsTrace>(std::move(path), clock);
    }
    bool writeTrace() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return !trace_ || trace_->write();
    }
    // Session replacement is forbidden until all mandatory batches have been acknowledged.
    bool begin(std::uint64_t id) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (id <= session_ || !queue_.empty() || inFlightSeq_ || !closed_)
            return false;
        session_ = id;
        last_ = 0;
        previous_ = Json::object();
        shutdownSlots_ = 0;
        shutdownReserved_ = false;
        closed_ = false;
        return true;
    }
    // Last resort when joining the owner without a concurrent reader. Preserve
    // the already retained reply, a queued save cancellation and the terminal.
    // The per-batch limit stays in force. Only the producer calls this once,
    // after it has closed the transport and stopped accepting commands.
    void reserveShutdownTail(std::uint64_t session) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!closed_ && session == session_ && !shutdownReserved_) {
            shutdownReserved_ = true;
            shutdownSlots_ = 3;
        }
    }
    void close() {
        std::lock_guard<std::mutex> lock(mutex_);
        closed_ = true;
    }
    Status submit(std::uint64_t session, std::uint64_t seq, const std::string &requestId,
                  const std::string &action, const Json &reply, bool fullAdvance = false) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (closed_)
            return Status::closed;
        if (session != session_)
            return Status::wrongSession;
        if (seq <= last_)
            return Status::stale;
        if (seq != last_ + 1)
            return Status::gap;
        if (requestId.empty() || action.empty() || !reply.is_object())
            return Status::invalid;
        try {
            // Avoid copying an oversized save before deciding it cannot fit.
            if (reply.contains("save") &&
                (!reply.at("save").is_string() ||
                 reply.at("save").get_ref<const std::string &>().size() > maxBytes_))
                return reply.at("save").is_string() ? Status::oversize : Status::invalid;
            Json next = previous_, events = Json::array();
            auto transition = [&](const char *name, const Json &value) {
                if (!next.contains(name) || next.at(name) != value) {
                    events.push_back({{"type", "transition"}, {"field", name}, {"value", value}});
                    next[name] = value;
                }
            };
            for (const char *field :
                 {"raid", "hiring", "pauses", "result", "money", "center", "extra", "gesture"})
                if (reply.contains(field))
                    transition(field, reply.at(field));
            if (reply.contains("tutorial")) {
                const auto &tutorial = reply.at("tutorial");
                if (!tutorial.is_object())
                    return Status::invalid;
                if (tutorial.contains("presentation"))
                    transition("tutorial.presentation", tutorial.at("presentation"));
                if (tutorial.contains("hiringNarration"))
                    transition("tutorial.hiringNarration", tutorial.at("hiringNarration"));
                if (tutorial.contains("profileRecords")) {
                    const auto &records = tutorial.at("profileRecords");
                    if (!records.is_array())
                        return Status::invalid;
                    for (const auto &item : records) {
                        if (!item.is_string())
                            return Status::invalid;
                        events.push_back({{"type", "profile"}, {"value", item}});
                    }
                }
                if (tutorial.contains("value") && !tutorial.at("value").is_null())
                    events.push_back({{"type", "tutorialResult"}, {"value", tutorial.at("value")}});
            }
            if (reply.contains("music")) {
                const auto &music = reply.at("music");
                if (!music.is_object()) return Status::invalid;
                events.push_back({{"type", "music"}, {"value", music}});
            }
            if (reply.contains("cues")) {
                const auto &cues = reply.at("cues");
                if (!cues.is_array())
                    return Status::invalid;
                for (const auto &item : cues) {
                    if (!item.is_string())
                        return Status::invalid;
                    events.push_back({{"type", "cue"}, {"value", item}});
                }
            }
            if (reply.contains("hudFeedback")) {
                if (!reply.at("hudFeedback").is_object()) return Status::invalid;
                events.push_back({{"type", "hudFeedback"}, {"value", reply.at("hudFeedback")}});
            }
            // Farm contacts are edges, never deduplicate them as state.
            for (const auto *field : {"waterAudio", "sowAudio", "harvestAudio"}) {
                if (!reply.contains(field))
                    continue;
                const auto &contacts = reply.at(field);
                if (!contacts.is_array())
                    return Status::invalid;
                for (const auto &item : contacts) {
                    if (!item.is_object())
                        return Status::invalid;
                    events.push_back({{"type", field}, {"value", item}});
                }
            }
            if (reply.contains("error")) {
                if (!reply.at("error").is_string())
                    return Status::invalid;
                events.push_back({{"type", "error"}, {"value", reply.at("error")}});
            }
            if (reply.contains("advanceAck") || reply.contains("advanceUnconfirmed")) {
                const bool ack = reply.contains("advanceAck");
                if (action != "advance" || (ack && reply.contains("advanceUnconfirmed")))
                    return Status::invalid;
                const auto &id = reply.at(ack ? "advanceAck" : "advanceUnconfirmed").at("requestId");
                if (!id.is_number_integer() || id <= 0 || id.dump() != requestId)
                    return Status::invalid;
                if (ack) {
                    const double v = reply.at("advanceAck").at("inputSecondsConsumed").get<double>();
                    if (!(v >= 0 && v <= 1))
                        return Status::invalid;
                }
            }
            if (reply.contains("advanceAck"))
                events.push_back({{"type", "advanceAck"}, {"value", reply.at("advanceAck")}});
            if (reply.contains("advanceUnconfirmed"))
                events.push_back({{"type", "advanceUnconfirmed"}, {"value", reply.at("advanceUnconfirmed")}});
            if (reply.contains("sessionClosed")) {
                if (!reply.at("sessionClosed").is_string())
                    return Status::invalid;
                events.push_back({{"type", "sessionClosed"}, {"value", reply.at("sessionClosed")}});
            }
            if (reply.contains("guide"))
                events.push_back({{"type", "guide"}, {"value", reply.at("guide")}});
            if (reply.contains("note") && !reply.at("note").is_string())
                return Status::invalid;
            if ((action != "advance" && action != "sessionClose" && action != "tutorialGuide") ||
                (reply.contains("note") && !reply.at("note").get_ref<const std::string &>().empty())) {
                Json result = {{"type", "commandResult"},
                               {"action", action},
                               {"note", reply.value("note", std::string{})}};
                if (action == "wall" && reply.contains("wallIssue"))
                    result["wallIssue"] = reply.at("wallIssue");
                if (reply.contains("money"))
                    result["money"] = reply.at("money");
                if (reply.contains("error"))
                    result["error"] = reply.at("error");
                events.push_back(std::move(result));
            }
            if (reply.contains("save"))
                events.push_back({{"type", "save"}, {"value", reply.at("save")}});
            if (next.dump().size() > maxBytes_)
                return Status::oversize;
            if (events.empty()) {
                last_ = seq;
                previous_ = std::move(next);
                traceAccepted(seq);
                return Status::accepted;
            }
            const std::size_t cost =
                events.dump().size() + sizeof(session) + requestId.size() + action.size();
            if (cost > maxBytes_)
                return Status::oversize;
            // Only a validated full advance with no other emitted event can be
            // represented by the next consecutive full advance. Never touch a
            // batch already loaned to a consumer or cross an effect boundary.
            const bool compactable = compactPureAdvances_ && fullAdvance && action == "advance" &&
                                     events.size() == 1 && events.at(0).at("type") == "advanceAck" &&
                                     !reply.at("advanceAck").contains("inputStopReason");
            if (compactable && !shutdownReserved_ && !queue_.empty() && queue_.back().compactableAdvance &&
                queue_.back().sequence == seq - 1) {
                const auto oldCost = queue_.back().bytes;
                if (bytes_ - oldCost > maxBytes_ - cost) {
                    if (trace_ && !traceFull_) { trace("full", seq); traceFull_ = true; }
                    return Status::full;
                }
                Batch replacement{session, requestId, action, seq, std::move(events), cost, true};
                queue_.back() = std::move(replacement);
                bytes_ = bytes_ - oldCost + cost;
                last_ = seq;
                previous_ = std::move(next);
                traceAccepted(seq);
                return Status::accepted;
            }
            if (queue_.size() + (inFlightSeq_ ? 1u : 0u) >= maxBatches_ || bytes_ > maxBytes_ - cost) {
                if (!shutdownSlots_) {
                    if (trace_ && !traceFull_) { trace("full", seq); traceFull_ = true; }
                    return Status::full;
                }
                --shutdownSlots_;
            }
            queue_.push_back(Batch{session, requestId, action, seq, std::move(events), cost, compactable});
            bytes_ += cost;
            last_ = seq;
            previous_ = std::move(next);
            traceAccepted(seq);
            return Status::accepted;
        } catch (const Json::exception &) {
            return Status::invalid;
        }
    }
    // Owner signals terminal state explicitly; retry only local enqueue after full.
    Status finish(std::uint64_t session, std::uint64_t seq, const std::string &requestId,
                  const std::string &reason) {
        const auto result = submit(session, seq, requestId, "sessionClose", Json{{"sessionClosed", reason}});
        if (result == Status::accepted)
            close();
        return result;
    }
    std::optional<Batch> take(std::uint64_t expectedSession = 0) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (expectedSession && session_ && session_ != expectedSession)
            throw std::invalid_argument("wrong effects queue");
        if (inFlightSeq_ || queue_.empty())
            return std::nullopt;
        Batch b = std::move(queue_.front());
        queue_.pop_front();
        inFlightSeq_ = b.sequence;
        inFlightBytes_ = b.bytes;
        trace("take", b.sequence);
        return b;
    }
    // Ack only after durable side effects succeed; on failure the consumer retains the batch.
    bool ack(std::uint64_t session, std::uint64_t seq) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (session != session_ || !inFlightSeq_ || seq != inFlightSeq_)
            return false;
        bytes_ -= inFlightBytes_;
        inFlightBytes_ = 0;
        inFlightSeq_ = 0;
        trace("ack", seq);
        return true;
    }
    std::size_t pending() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return queue_.size() + (inFlightSeq_ ? 1u : 0u);
    }
};
