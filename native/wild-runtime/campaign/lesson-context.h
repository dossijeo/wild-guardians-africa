#pragma once
#include "farm-power.h"

namespace wild::campaign::lessons {
inline bool reminder(const Json &id) {
    return id=="reminder.shield" || id=="reminder.growth" || id=="reminder.multiply";
}
inline bool farming(const Json &id) {
    return id=="magic.growth" || id=="magic.multiply" || id=="reminder.growth" || id=="reminder.multiply";
}
inline bool nearFarm(const Json &game) {
    using namespace workforce;
    for (const auto &animal:game.at("raid").at("animals")) {
        if (!attackable(animal,game.at("elapsed"))) continue;
        const double x=animal.at("x"),z=animal.at("z");
        auto near=[&](const Json &p) {
            return std::abs(p.at("x").get<double>()-x)<=12. && std::abs(p.at("z").get<double>()-z)<=12.;
        };
        for (const auto &p:game.at("plants")) if (p.at("alive")==true && near(p)) return true;
        for (const auto &s:game.at("structures")) if (s.at("status")=="intact" && near(s)) return true;
    }
    return false;
}
inline bool recovering(const Json &game) {
    for (const auto &w:game.at("workers")) if (workforce::present(w,"incapacitated")) return true;
    for (const auto &p:game.at("people")) if (p.at("recoveryUntil")>=game.at("day")) return true;
    return false;
}
struct Farm {
    bool growing=false, multiplying=false, watered=false;
    explicit Farm(const Json &game) {
        using namespace workforce;
        bool dry=false;
        for (const auto &p:game.at("plants")) {
            if (!p.at("alive").get<bool>()) continue;
            watered=true;
            const auto &water=p.at("water");
            const bool due=std::any_of(water.begin(),water.end(),[](const auto &slot){return slot.at("status")=="due";});
            dry|=due;
            if (!growing && !due && power::availableTarget(game,p,true) && power::requestedPower(p,true)>0) growing=true;
            if (!multiplying && power::availableTarget(game,p,false) && power::requestedPower(p,false)>0) multiplying=true;
            if (growing && multiplying && (dry || game.at("day")>1)) break;
        }
        watered&=!dry;
    }
};
} // namespace wild::campaign::lessons