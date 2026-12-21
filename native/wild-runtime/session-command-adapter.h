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
    // Any type with the public WorldControls action/pointX/pointZ/crop/crew fields.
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
        if (c.action == "hire") {
            for (const auto n : c.crew)
                if (n < 0)
                    return failure(Error::invalidData);
            return success(session, id, Json{{"action", "hire"}, {"crew", c.crew}});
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
