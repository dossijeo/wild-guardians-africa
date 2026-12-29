#pragma once
#include <json.hpp>

namespace wild::campaign {
// A clock hint for human clients. Neither the simulation nor a save owns a speed.
// The visible row list can miss an arrival waiting for admission at the gate.
inline void publishFieldPace(nlohmann::json &reply, const nlohmann::json &game, bool guided) {
    bool idle = reply.at("raid") == false && reply.at("actors").empty();
    if (idle) for (const auto &worker : game.at("workers")) {
        const auto &status = worker.at("status");
        if (status == "home" || status == "gone") continue;
        // A contract without a center stays in the village (Arrivals::restore).
        if (status == "waiting" && (!worker.contains("centerId") || worker.at("centerId").is_null())) continue;
        idle = false;
        break;
    }
    bool lesson = false;
    if (guided) {
        const auto &t = game.at("tutorial");
        lesson = !t.at("reading").is_null() ||
                 (game.at("day") == 1 && t.at("step") != "done" && t.at("basicSkipped") != true) ||
                 (reply.contains("tutorial") && !reply.at("tutorial").at("presentation").is_null());
    }
    reply["idleField"] = idle;
    reply["holdFastForward"] = lesson || !game.contains("initialPreparation") ||
        game.at("initialPreparation") != false ||
        reply.at("hiring") != false || !reply.at("pauses").empty() || !reply.at("result").is_null() ||
        (reply.contains("microevent") && !reply.at("microevent").is_null());
}
} // namespace wild::campaign
