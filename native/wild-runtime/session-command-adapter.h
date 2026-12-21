#pragma once
#include "tutorial-scheduler.h"
#include <json.hpp>
#include <array>
#include <cmath>
#include <cstdint>
#include <optional>
#include <string>
#include <utility>

// Constructs only SessionOwner-compatible payloads. It never submits them.
class SessionCommandAdapter {
  public:
    using Json = nlohmann::json;
    enum class Error { none, invalidIdentity, invalidData, unsupported, staleTutorial };
    struct Command {
        std::uint64_t session = 0, id = 0;
        Json payload;
        std::optional<TutorialDismiss> ticket;
    };
    struct Result {
        Error error = Error::none;
        std::optional<Command> command;
    };

  private:
    static bool validName(const std::string &value, bool allowEmpty) {
        if (value.empty())
            return allowEmpty;
        return value.size() <= 128 &&
               value.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-") ==
                   std::string::npos;
    }
    static Result failure(Error e) { return {e, std::nullopt}; }
    static Result success(std::uint64_t session, std::uint64_t id, Json payload,
                          std::optional<TutorialDismiss> ticket = {}) {
        return {Error::none, Command{session, id, std::move(payload), std::move(ticket)}};
    }

  public:
    // Reads only the WorldControls fields required by the selected action.
    template <class Controls>
    static Result controls(std::uint64_t session, std::uint64_t id, const Controls &c) {
        if (!session || !id)
            return failure(Error::invalidIdentity);
        if (c.action == "recommended" || c.action == "save")
            return success(session, id, Json{{"action", c.action}});
        if (c.action == "plant") {
            if (!std::isfinite(c.pointX) || !std::isfinite(c.pointZ) || c.crop < 0 || c.crop >= 8)
                return failure(Error::invalidData);
            return success(session, id,
                           Json{{"action", "plant"}, {"x", c.pointX}, {"z", c.pointZ}, {"crop", c.crop}});
        }
        if (c.action == "hire" || c.action == "extra") {
            for (const auto n : c.crew)
                if (n < 0)
                    return failure(Error::invalidData);
            return success(session, id, Json{{"action", c.action}, {"crew", c.crew}});
        }
        if (c.action == "center" || c.action == "shield") {
            if (!std::isfinite(c.pointX) || !std::isfinite(c.pointZ))
                return failure(Error::invalidData);
            return success(session, id, Json{{"action", c.action}, {"x", c.pointX}, {"z", c.pointZ}});
        }
        if (c.action == "wall") {
            if (!std::isfinite(c.startX) || !std::isfinite(c.startZ) || !std::isfinite(c.pointX) ||
                !std::isfinite(c.pointZ) || c.material < 0 || c.material >= 5)
                return failure(Error::invalidData);
            return success(session, id,
                           Json{{"action", "wall"},
                                {"startX", c.startX},
                                {"startZ", c.startZ},
                                {"x", c.pointX},
                                {"z", c.pointZ},
                                {"material", c.material}});
        }
        if (c.action == "attack" || c.action == "growth" || c.action == "multiply" || c.action == "bless") {
            if (c.targetId.empty())
                return failure(Error::invalidData);
            Json payload = {{"action", c.action}, {"targetId", c.targetId}};
            try {
                if (payload.dump().size() > 8192)
                    return failure(Error::invalidData);
            } catch (const Json::exception &) {
                return failure(Error::invalidData);
            }
            return success(session, id, std::move(payload));
        }
        return failure(Error::unsupported);
    }
    static Result tutorial(std::uint64_t session, std::uint64_t id,
                           const TutorialScheduler::Decision &decision, const TutorialPresentation &reading) {
        using Kind = TutorialScheduler::Kind;
        if (!session || !id || decision.session != session || !decision.nonce)
            return failure(Error::invalidIdentity);
        if (decision.kind == Kind::Present || decision.kind == Kind::Update) {
            if (decision.ticket)
                return failure(Error::invalidData);
            return success(
                session, id,
                Json{{"action", decision.kind == Kind::Present ? "tutorialPresent" : "tutorialUpdate"}});
        }
        if (decision.kind != Kind::Dismiss)
            return failure(Error::unsupported);
        if (!decision.ticket || !reading.view() || !reading.pendingMatches(*decision.ticket))
            return failure(Error::staleTutorial);
        const auto &d = *decision.ticket;
        const auto &view = *reading.view();
        if (!d.ticket || !validName(d.id, false) || !validName(d.variant, true) || d.id != view.id ||
            d.variant != view.variant || decision.language != view.language ||
            (view.language != "es" && view.language != "en"))
            return failure(Error::staleTutorial);
        if (d.skip && (d.id != "basic.introduction" || !view.reading || !view.canSkip))
            return failure(Error::staleTutorial);
        return success(session, id,
                       Json{{"action", d.skip ? "tutorialSkip" : "tutorialDismiss"},
                            {"messageId", d.id},
                            {"variant", d.variant},
                            {"automatic", d.automatic}},
                       d);
    }
};
