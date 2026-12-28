#pragma once
#include "view.h"

namespace wild::campaign::shield {
inline const Json *active(const Json &game) {
    for (const auto &s:game.at("spells"))
        if (s.at("kind")=="shield" && s.at("remaining")>1e-9) return &s;
    return nullptr;
}

inline bool coordinates(const Json &v) {
    return v.contains("x") && v.contains("z") && v.at("x").is_number() && v.at("z").is_number() &&
           std::isfinite(v.at("x").get<float>()) && std::isfinite(v.at("z").get<float>());
}

inline void checkCheckpoint(const Json &game) {
    using namespace workforce::model;
    const auto cooldown=game.at("cooldowns").value("shield",0.);
    const auto reject=[] { throw std::invalid_argument("Invalid shield checkpoint"); };
    if (!std::isfinite(cooldown) || cooldown<0 || cooldown>shieldCooldown) reject();
    bool seen=false;
    for (const auto &s:game.at("spells")) {
        if (s.at("kind")!="shield") continue;
        const double left=s.at("remaining");
        if (seen || !coordinates(s) || !s.at("id").is_string() || s.at("radius")!=shieldRadius ||
            workforce::present(s,"targetPlantId") || !(left>0 && left<=spellSeconds[0]) ||
            std::abs((shieldCooldown-cooldown)-(spellSeconds[0]-left))>1e-8) reject();
        seen=true;
    }
}

inline double distance(const Json &a,double x,double z) {
    return std::hypot(a.at("x").get<double>()-x,a.at("z").get<double>()-z);
}

inline bool cast(Json &game,const Json &input,const std::string &command) {
    using namespace workforce;
    const Permissions rules(game);
    if (!shieldReady(game,rules) || contains(game.at("commandIds"),command) ||
        !coordinates(input)) return false;
    const double x=input.at("x"),z=input.at("z"),r=model::shieldRadius;
    for (const auto &s:game.at("spells")) {
        if (s.at("remaining")<=0) continue;
        const double d=distance(s,x,z);
        if (present(s,"targetPlantId") ? d<=r : d<r+s.at("radius").get<double>()) return false;
    }
    if (rules.raid) for (const auto &a:game.at("raid").at("animals"))
        if (a.at("status")!="gone" && distance(a,x,z)<r+a.at("radius").get<double>()) return false;
    const auto next=game.at("nextId").get<std::uint64_t>();
    const auto id="spell-"+std::to_string(next);
    const double duration=model::spellSeconds[0];
    game.at("nextId")=next+1;
    game.at("commandIds").push_back(command);
    game.at("spells").push_back({{"id",id},{"kind","shield"},{"x",x},{"z",z},
                                 {"radius",r},{"remaining",duration}});
    game.at("cooldowns")["shield"]=model::shieldCooldown;
    publishEvent(game,{{"type","SpellActivated"},{"commandId",command},{"spellId",id},
        {"kind","shield"},{"x",x},{"z",z},{"targetId",nullptr},{"duration",duration},
        {"simulationDay",game.at("day")},{"presentation",{{"elapsed",game.at("elapsed")}}}});
    return true;
}
} // namespace wild::campaign::shield
