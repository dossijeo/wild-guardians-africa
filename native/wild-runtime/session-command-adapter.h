#pragma once
#include "tutorial-scheduler.h"
#include "guide-query.h"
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
        std::optional<GuideRequest> guide;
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
        return {Error::none, Command{session, id, std::move(payload), std::move(ticket), std::nullopt}};
    }

  public:
    struct Payload {
        Error error;
        Json value;
    };

  private:
    static Payload checkedPayload(Json payload) {
        try {
            if (payload.dump().size() > 8192)
                return {Error::invalidData, {}};
        } catch (const Json::exception &) {
            return {Error::invalidData, {}};
        }
        return {Error::none, std::move(payload)};
    }

  public:
    // LiveWorld consumes its action once per input event. No transport identity
    // is required to validate and freeze the payload for its existing pipe.
    template <class Controls> static Payload controlPayload(const std::string &action, const Controls &c) {
        if (action == "recommended" || action == "save" || action == "continuePostgame" ||
            action == "openInitialHiring")
            return {Error::none, Json{{"action", action}}};
        if (action == "plant") {
            if (!std::isfinite(c.pointX) || !std::isfinite(c.pointZ) || c.crop < 0 || c.crop >= 8)
                return {Error::invalidData, {}};
            return {Error::none,
                    Json{{"action", "plant"}, {"x", c.pointX}, {"z", c.pointZ}, {"crop", c.crop}}};
        }
        if (action == "hire" || action == "extra") {
            for (const auto n : c.crew)
                if (n < 0)
                    return {Error::invalidData, {}};
            Json payload = {{"action", action}, {"crew", c.crew}};
            if (action == "extra" && !c.extraCenterId.empty())
                payload["targetId"] = c.extraCenterId;
            return checkedPayload(std::move(payload));
        }
        if (action == "previewVillage" || action == "foundVillage") {
            if (!std::isfinite(c.pointX) || !std::isfinite(c.pointZ) || !validName(c.settlementCulture,false))
                return {Error::invalidData, {}};
            return checkedPayload({{"action",action},{"culture",c.settlementCulture},{"x",c.pointX},{"z",c.pointZ}});
        }
        if (action == "center" || action == "shield") {
            if (!std::isfinite(c.pointX) || !std::isfinite(c.pointZ))
                return {Error::invalidData, {}};
            return {Error::none, Json{{"action", action}, {"x", c.pointX}, {"z", c.pointZ}}};
        }
        if (action == "wall") {
            if (!std::isfinite(c.startX) || !std::isfinite(c.startZ) || !std::isfinite(c.pointX) ||
                !std::isfinite(c.pointZ) || c.material < 0 || c.material >= 5)
                return {Error::invalidData, {}};
            Json wall{{"action", "wall"},
                                      {"startX", c.startX},
                                      {"startZ", c.startZ},
                                      {"x", c.pointX},
                                      {"z", c.pointZ},
                                      {"material", c.material}};
            if (!c.wallBends.empty()) wall["bends"] = c.wallBends;
            return {Error::none, std::move(wall)};
        }
        if (action == "attack" || action == "growth" || action == "multiply" || action == "bless" ||
            action == "repair" || action == "harvest" || action == "removeWall") {
            if (c.targetId.empty())
                return {Error::invalidData, {}};
            Json payload = {{"action", action}, {"targetId", c.targetId}};
            if (action == "attack" || action == "bless") c.appendAttackView(payload);
            return checkedPayload(std::move(payload));
        }
        return {Error::unsupported, {}};
    }
    // Reads only the WorldControls fields required by the selected action.
    template <class Controls>
    static Result controls(std::uint64_t session, std::uint64_t id, const Controls &c) {
        if (!session || !id)
            return failure(Error::invalidIdentity);
        auto prepared = controlPayload(c.action, c);
        if (prepared.error != Error::none)
            return failure(prepared.error);
        return success(session, id, std::move(prepared.value));
    }
    // Keep the GuideQuery epoch outside the wire payload, indexed by command id.
    static Result guide(std::uint64_t session, std::uint64_t id, const GuideRequest &request) {
        if (!session || !id || !request.epoch)
            return failure(Error::invalidIdentity);
        if (request.tool != "center" && request.tool != "plant")
            return failure(Error::invalidData);
        auto result = success(session, id, Json{{"action", "tutorialGuide"}, {"toolKind", request.tool}});
        result.command->guide = request;
        return result;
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
