#pragma once
#include "presentation-events.h"
#include "raid-entry.h"
#include "work-routes.h"

namespace wild::campaign::checkpoint {
using Json=nlohmann::json;

inline void save(Json &copy,const raids::Wave &wave,const Json &gesture) {
    copy.erase("_commandEvents");
    copy.erase("events");
    copy.erase("workerNativeAuthorityCheckpoint");
    for (auto &row:copy.at("structures")) row.erase("collapseRemaining");
    for (auto &worker:copy.at("workers"))
        for (auto key:{"path","taskApproach","deliveryApproach","idleState"}) worker.erase(key);
    if (!gesture.is_null()) copy["activeGesture"]=gesture;
    if (!workforce::present(copy,"raid")) return;
    auto &raid=copy.at("raid");
    raid.erase("reservations");
    for (auto &a:raid.at("animals")) {
        a.erase("path");
        a.erase("reservation");
    }
    copy["wildEncounter"]=wave.orders();
}

inline Json takeGesture(Json &game) {
    if (!game.contains("activeGesture")) return nullptr;
    auto g=std::move(game.at("activeGesture"));
    game.erase("activeGesture");
    auto point=[](const Json &p) {
        for (auto axis:{"x","y","z"})
            if (!p.contains(axis) || !p.at(axis).is_number() || !std::isfinite(p.at(axis).get<float>())) return false;
        return true;
    };
    if (!g.is_object() || !g.contains("kind") || !g.at("kind").is_string() ||
        !g.contains("at") || !g.at("at").is_number() ||
        !guardian::gestureVisible(game.at("elapsed").get<double>()-g.at("at").get<double>()) ||
        !g.contains("origin") || (!g.at("origin").is_null() && !point(g.at("origin"))) ||
        !g.contains("contact") || !point(g.at("contact")))
        throw std::invalid_argument("Invalid current cast");
    return g;
}
} // namespace wild::campaign::checkpoint
