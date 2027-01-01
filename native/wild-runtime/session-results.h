#pragma once
#include "response-effects.h"
#include "campaign/wall-probe.h"
#include <cstdint>
#include <functional>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>

// Presentation-thread only. `apply` never takes or acknowledges queue ownership.
class SessionResults {
  public:
    using Json = nlohmann::json;
    enum class SaveResult { none, written, rejected, failed, uncertain };
    struct Notice {
        std::uint64_t session = 0, sequence = 0;
        std::string requestId, action, note, error;
        SaveResult save = SaveResult::none;
        wild::campaign::WallIssue wallIssue{};
    };
    static wild::campaign::WallIssue readWallIssue(const Json &receipt) {
        if (!receipt.contains("wallIssue")) return {};
        const auto &i = receipt.at("wallIssue");
        return {i.at(0).get<int>(), i.at(1).get<int>(), i.at(2).get<int>()};
    }
    // Save is called once per batch, by reference. Throw means unknown outcome.
    using WriteSave = std::function<SaveResult(const std::string &)>;
    // False or throw means notification not acknowledged; must be idempotent
    // by (session,sequence) if the callback may fail after displaying it.
    using Notify = std::function<bool(const Notice &)>;

  private:
    struct Pending {
        const ResponseEffects::Batch *batch = nullptr;
        bool hiring = false, closed = false, needsNotice = false, writeAttempted = false;
        std::optional<Json> pauses, result;
        const std::string *save = nullptr;
        Notice notice;
    };
    std::uint64_t session_, last_ = 0;
    WriteSave write_;
    Notify notify_;
    bool hiring_ = false, closed_ = false;
    Json pauses_ = Json::array(), result_ = nullptr;
    std::optional<Pending> pending_;
    bool prepare(const ResponseEffects::Batch &b) {
        if (!b.events.is_array() || !b.sequence || b.requestId.empty() || b.action.empty())
            return false;
        Pending p;
        p.batch = &b;
        p.hiring = hiring_;
        p.closed = closed_;
        p.notice = {session_, b.sequence, b.requestId, b.action, "", "", SaveResult::none};
        bool sawCommand = false, sawError = false, sawSave = false;
        try {
            for (const auto &event : b.events) {
                if (!event.is_object() || !event.contains("type") || !event.at("type").is_string())
                    return false;
                const auto &type = event.at("type").get_ref<const std::string &>();
                if (type == "transition") {
                    const auto &field = event.at("field").get_ref<const std::string &>();
                    const auto &v = event.at("value");
                    if (field == "hiring") {
                        if (!v.is_boolean())
                            return false;
                        p.hiring = v.get<bool>();
                    } else if (field == "pauses") {
                        if (!v.is_array())
                            return false;
                        p.pauses = v;
                    } else if (field == "result")
                        p.result = v;
                } else if (type == "error") {
                    if (sawError || !event.at("value").is_string())
                        return false;
                    sawError = true;
                    p.notice.error = event.at("value").get<std::string>();
                    p.needsNotice = true;
                } else if (type == "commandResult") {
                    if (sawCommand || event.at("action") != b.action || !event.at("note").is_string())
                        return false;
                    sawCommand = true;
                    p.needsNotice = true;
                    p.notice.note = event.at("note").get<std::string>();
                    p.notice.wallIssue = readWallIssue(event);
                    if (event.contains("error")) {
                        if (!event.at("error").is_string())
                            return false;
                        const auto e = event.at("error").get<std::string>();
                        if (sawError && e != p.notice.error)
                            return false;
                        p.notice.error = e;
                    }
                } else if (type == "save") {
                    if (sawSave || b.action != "save" || !event.at("value").is_string())
                        return false;
                    sawSave = true;
                    p.save = &event.at("value").get_ref<const std::string &>();
                    p.needsNotice = true;
                } else if (type == "sessionClosed")
                    p.closed = true;
            }
            if (b.action == "save" && p.needsNotice) {
                if (!p.notice.note.empty() || !p.notice.error.empty() || !p.save)
                    p.notice.save = SaveResult::rejected;
            }
            pending_ = std::move(p);
            return true;
        } catch (const Json::exception &) {
            return false;
        }
    }

  public:
    SessionResults(std::uint64_t session, WriteSave write, Notify notify)
        : session_(session), write_(std::move(write)), notify_(std::move(notify)) {
        if (!session_ || !write_ || !notify_)
            throw std::invalid_argument("results callbacks");
    }
    bool hiring() const { return hiring_; }
    const Json &pauses() const { return pauses_; }
    const Json &result() const { return result_; }
    bool closed() const { return closed_; }
    bool apply(const ResponseEffects::Batch &b) {
        if (b.session != session_ || !b.sequence)
            return false;
        if (b.sequence == last_)
            return true;
        if (b.sequence < last_ || closed_)
            return false;
        if (pending_ && (pending_->batch != &b || pending_->notice.sequence != b.sequence))
            return false;
        if (!pending_ && !prepare(b))
            throw std::invalid_argument("malformed session result");
        auto &p = *pending_;
        if (p.save && p.notice.save == SaveResult::none && !p.writeAttempted) {
            p.writeAttempted = true;
            try {
                auto r = write_(*p.save);
                p.notice.save =
                    (r == SaveResult::written || r == SaveResult::failed || r == SaveResult::uncertain)
                        ? r
                        : SaveResult::uncertain;
            } catch (...) {
                p.notice.save = SaveResult::uncertain;
            }
        }
        if (p.needsNotice) {
            try {
                if (!notify_(p.notice))
                    return false;
            } catch (...) {
                return false;
            }
        }
        hiring_ = p.hiring;
        if (p.pauses)
            pauses_ = std::move(*p.pauses);
        if (p.result)
            result_ = std::move(*p.result);
        closed_ = p.closed;
        last_ = b.sequence;
        pending_.reset();
        return true;
    }
};
