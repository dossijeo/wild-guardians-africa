#pragma once
#include <json.hpp>
#include <optional>
#include <utility>

namespace wild::campaign::micro {
// Coalesce camera samples, retaining a completed gesture through a change
// of speed or view until the authority can validate it against the latest view.
inline void queueObservation(std::optional<nlohmann::json> &pending,nlohmann::json view) {
    if (pending && pending->contains("completed") && !view.contains("completed"))
        view["completed"]=std::move(pending->at("completed"));
    if (pending && pending->contains("contact") && !view.contains("contact") &&
        !view.value("moving",false) && !view.value("blocked",false))
        view["contact"]=std::move(pending->at("contact"));
    pending=std::move(view);
}

// Input describes what the player can see or did. Never accept a balance,
// timer, target selection, award or random seed from a display client.
inline bool validInput(const nlohmann::json &input) {
    if (!input.is_object() || !input.contains("action") || !input.at("action").is_string()) return false;
    const auto &action=input.at("action");
    if (action=="microDisable") return input.size()==1;
    if (action=="microSettle")
        return input.size()==3 && input.contains("ticket") && input.at("ticket").is_string() &&
               input.contains("outcome") && (input.at("outcome")=="completed" || input.at("outcome")=="cancelled");
    if (action!="microSchedule" || input.size()!=8 || !input.contains("visible") ||
        !input.at("visible").is_array() || input.at("visible").size()>256 ||
        !input.contains("speed") || !input.at("speed").is_number_integer() ||
        (input.at("speed")!=1 && input.at("speed")!=2 && input.at("speed")!=5) ||
        !input.contains("frequency")) return false;
    const auto &f=input.at("frequency");
    if (f!="off" && f!="low" && f!="adaptive" && f!="high") return false;
    for (auto k:{"blocked","moving","economy","losses"})
        if (!input.contains(k) || !input.at(k).is_boolean()) return false;
    for (const auto &id:input.at("visible"))
        if (!id.is_string() || id.get_ref<const std::string &>().empty()) return false;
    return true;
}
} // namespace wild::campaign::micro
