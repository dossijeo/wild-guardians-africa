#pragma once
#include <json.hpp>
#include <cmath>
#include <cstdint>
#include <limits>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>

struct GuideTarget {
    double x = 0, z = 0, y = 0;
    std::uint64_t sequence = 0;
    bool instant = false;
};
inline bool readGuideTarget(const nlohmann::json &target, const std::string &tool, std::uint64_t sequence,
                            std::optional<GuideTarget> &out) {
    if (tool != "center" && tool != "plant")
        return false;
    const char *identity = tool == "center" ? "center-site" : "plant-site";
    const char *kind = tool == "center" ? "point" : "tap";
    if (!target.is_object() || target.at("target") != identity || target.at("kind") != kind)
        return false;
    const auto &p = target.at("position");
    if (!p.is_array() || p.size() != 3 || !p[0].is_number() || !p[1].is_number() || !p[2].is_number())
        return false;
    const double x = p[0].get<double>(), y = p[1].get<double>(), z = p[2].get<double>();
    if (!std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z))
        return false;
    if (target.contains("instant") && !target.at("instant").is_boolean()) return false;
    out = GuideTarget{x, z, y, sequence, target.value("instant", false)};
    return true;
}
struct GuideRequest {
    std::string tool;
    std::uint64_t epoch = 0;
};
inline bool guideMaySend(bool active, bool commandQueued, bool dismissPending, bool pipeBusy, bool yielded,
                         bool regularReady) {
    return active && !commandQueued && !dismissPending && !pipeBusy && (!yielded || !regularReady);
}

// One-shot observations. Invalid/old replies never manufacture a target.
class GuideQuery {
    std::string tool_;
    std::uint64_t epoch_ = 0, lastSequence_ = 0;
    bool dirty_ = false;
    std::optional<GuideRequest> pending_;
    std::optional<GuideTarget> target_;
    void bump() {
        if (epoch_ == std::numeric_limits<std::uint64_t>::max())
            throw std::overflow_error("Guide epoch exhausted");
        ++epoch_;
    }

  public:
    void reset() {
        bump();
        tool_.clear();
        dirty_ = false;
        pending_.reset();
        target_.reset();
        lastSequence_ = 0;
    }
    void setTool(std::string tool) {
        if (tool != "center" && tool != "plant")
            tool.clear();
        if (tool == tool_)
            return;
        bump();
        tool_ = std::move(tool);
        target_.reset();
        dirty_ = !tool_.empty();
    }
    void invalidate() {
        if (tool_.empty())
            return;
        bump();
        target_.reset();
        dirty_ = true;
    }
    std::optional<GuideRequest> begin() {
        if (!dirty_ || pending_ || tool_.empty())
            return std::nullopt;
        dirty_ = false;
        pending_ = GuideRequest{tool_, epoch_};
        return pending_;
    }
    // Undo an unsent or cancelled observation without changing the tool epoch.
    bool cancel(const GuideRequest &request) {
        if (!pending_ || pending_->epoch != request.epoch || pending_->tool != request.tool)
            return false;
        pending_.reset();
        if (request.epoch == epoch_ && request.tool == tool_ && !tool_.empty())
            dirty_ = true;
        return true;
    }
    bool complete(const GuideRequest &request, const nlohmann::json &value) {
        if (!pending_ || pending_->epoch != request.epoch || pending_->tool != request.tool)
            return false;
        pending_.reset();
        if (request.epoch != epoch_ || request.tool != tool_)
            return false;
        target_.reset();
        try {
            if (!value.is_object() || value.at("toolKind") != request.tool ||
                !value.at("sequence").is_number_integer())
                return false;
            const auto signedSequence = value.at("sequence").get<std::int64_t>();
            if (signedSequence <= 0 || signedSequence > 9007199254740991LL ||
                std::uint64_t(signedSequence) <= lastSequence_)
                return false;
            const auto &target = value.at("target");
            if (target.is_null()) {
                lastSequence_ = std::uint64_t(signedSequence);
                return true;
            }
            if (!readGuideTarget(target, request.tool, std::uint64_t(signedSequence), target_))
                return false;
            lastSequence_ = std::uint64_t(signedSequence);
            return true;
        } catch (const std::exception &) {
            return false;
        }
    }
    const std::optional<GuideTarget> &target() const { return target_; }
    const std::string &tool() const { return tool_; }
};
