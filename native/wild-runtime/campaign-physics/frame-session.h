#pragma once
#include "palette-view.h"
#include "exit-view.h"
#include <algorithm>
#include <stdexcept>

namespace wild::campaign {
// One session per pipe. A valid reply replaces all poses, even when it
// contains no impacts. Reusing an old body after release is never allowed.
class FrameSession {
    std::string session_;
    std::uint64_t sequence_ = 0;
    double elapsed_ = 0;
    std::vector<PaletteView> poses_;
    std::vector<ExitView> exits_;

  public:
    void accept(const nlohmann::json &reply, const std::vector<uint8_t> &binary) {
        const auto &owners = reply.at("impactOwners");
        const auto &session = owners.at("session").get_ref<const std::string &>();
        const auto &seq = owners.at("seq");
        const double at = reply.at("elapsed").get<double>();
        if (session.empty() || (sequence_ && session != session_) || !seq.is_number_unsigned() ||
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
        if (!decodeExits(reply, binary, prefix, exits) ||
            std::any_of(exits.begin(), exits.end(), [&](const auto &e) { return e.at < elapsed_; }) ||
            !decodePalettes(reply, binary, prefix, poses_))
            throw std::runtime_error("Malformed campaign palette block");
        if (!sequence_)
            session_ = session;
        exits_.swap(exits);
        ++sequence_;
        elapsed_ = at;
    }
    std::vector<ExitView> takeExits() noexcept { return std::exchange(exits_, {}); }
    PaletteView *find(const std::string &id) noexcept {
        for (auto &pose : poses_)
            if (pose.id == id)
                return &pose;
        return nullptr;
    }
};
} // namespace wild::campaign
