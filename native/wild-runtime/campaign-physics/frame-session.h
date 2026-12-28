#pragma once
#include "frame-body.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <memory>
#include <limits>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace wild::campaign {
// One session per pipe. Previously published bodies own their data independently.
class FrameSession {
    static constexpr std::size_t maxHistory = 256;
    std::string session_;
    std::uint64_t sequence_ = 0;
    double elapsed_ = 0;
    std::vector<PaletteView> poses_;
    std::vector<ExitView> exits_; // one-shot synchronous API
    std::vector<std::shared_ptr<const ExitView>> history_;
    std::shared_ptr<const FrameBody> published_;

    static bool equalExit(const ExitView &a, const ExitView &b) noexcept {
        if (a.id != b.id || a.species != b.species || a.at != b.at ||
            a.transforms.size() != b.transforms.size())
            return false;
        for (std::size_t i = 0; i < a.transforms.size(); ++i)
            if (a.transforms[i].v != b.transforms[i].v)
                return false;
        return true;
    }
    static bool eligible(const nlohmann::json &reply, const ExitView &e) {
        for (const auto &row : reply.at("impactOwners").at("rows"))
            if (row.at("id") == e.id)
                return false;
        for (const auto &actor : reply.at("actors"))
            if (actor.is_object() && actor.value("id", std::string{}) == e.id)
                return actor.value("species", std::string{}) == e.species;
        return false;
    }

  public:
    void accept(const nlohmann::json &reply, const std::vector<uint8_t> &binary) {
        const auto &owners = reply.at("impactOwners");
        const auto &session = owners.at("session").get_ref<const std::string &>();
        const auto &seq = owners.at("seq");
        const double at = reply.at("elapsed").get<double>();
        if (session.empty() || (sequence_ && session != session_) || !seq.is_number_unsigned() ||
            sequence_ == std::numeric_limits<std::uint64_t>::max() ||
            seq.get<std::uint64_t>() != sequence_ + 1 || !std::isfinite(at) || at < elapsed_ ||
            !reply.at("palettes").is_array() || !reply.at("palettes").empty() ||
            reply.contains("localPhysics"))
            throw std::runtime_error("Mismatched campaign frame");
        for (const auto &row : owners.at("rows")) {
            const auto &phase = row.at("phase").get_ref<const std::string &>();
            const double since = row.at("since").get<double>();
            if (!std::isfinite(since) || since < 0 || since > at ||
                (phase != "falling" && phase != "rolling" && phase != "recovering"))
                throw std::runtime_error("Invalid campaign body state");
        }
        std::size_t prefix = 0;
        std::vector<ExitView> exits;
        std::vector<PaletteView> poses;
        if (!decodeExits(reply, binary, prefix, exits) || !decodePalettes(reply, binary, prefix, poses))
            throw std::runtime_error("Malformed campaign palette block");
        // Stage every change before committing: malformed input or allocation failure
        // must not alter the previous accepted frame or its one-shot exits.
        auto history = history_;
        history.erase(
            std::remove_if(history.begin(), history.end(),
                           [&](const auto &e) { return at - e->at >= .30 || !eligible(reply, *e); }),
            history.end());
        for (const auto &e : exits) {
            auto old =
                std::find_if(history.begin(), history.end(), [&](const auto &p) { return p->id == e.id; });
            if (old != history.end() && (*old)->at == e.at) {
                if (!equalExit(**old, e))
                    throw std::runtime_error("Conflicting repeated exit");
                continue;
            }
            // An expired duplicate is harmless and must not stop the clock.
            if (e.at < elapsed_) {
                const auto previous = std::find_if(history_.begin(), history_.end(), [&](const auto &p) {
                    return p->id == e.id && p->at == e.at;
                });
                if (previous != history_.end() && equalExit(**previous, e) && at - e.at >= .30)
                    continue;
                throw std::runtime_error("Stale campaign exit");
            }
            if (old != history.end())
                history.erase(old);
            if (at - e.at >= .30)
                continue;
            if (history.size() >= maxHistory) {
                const auto oldest =
                    std::min_element(history.begin(), history.end(),
                                     [](const auto &a, const auto &b) { return a->at < b->at; });
                history.erase(oldest);
            }
            history.push_back(std::make_shared<const ExitView>(e));
        }
        std::string firstSession;
        if (!sequence_)
            firstSession = session;
        if (!sequence_)
            session_.swap(firstSession);
        poses_.swap(poses);
        exits_.swap(exits);
        history_.swap(history);
        published_.reset();
        ++sequence_;
        elapsed_ = at;
    }
    std::shared_ptr<const FrameBody> publish(std::shared_ptr<const WorldFrame> terrain = {}) {
        if (published_)
            return published_;
        if (!terrain && poses_.empty() && history_.empty())
            return {};
        auto body = std::make_shared<FrameBody>();
        body->terrain = std::move(terrain);
        body->exits = history_;          // pointer copies only; ExitView identity is stable
        body->poses = std::move(poses_); // float vectors are never copied
        published_ = std::move(body);
        return published_;
    }
    std::vector<ExitView> takeExits() noexcept { return std::exchange(exits_, {}); }
    PaletteView *find(const std::string &id) noexcept {
        // Preserve the legacy mutable API even after publishing; callers must
        // not mutate a published frame, so published data is not exposed here.
        for (auto &pose : poses_)
            if (pose.id == id)
                return &pose;
        return nullptr;
    }
    void reset() noexcept {
        session_.clear();
        sequence_ = 0;
        elapsed_ = 0;
        poses_.clear();
        exits_.clear();
        history_.clear();
        published_.reset();
    }
};
} // namespace wild::campaign
