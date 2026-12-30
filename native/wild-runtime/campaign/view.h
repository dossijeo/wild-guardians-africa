#pragma once
#include "startup-budget.h"
#include "fertility.h"
#include "blessing-lights.h"
#include "../simulation-time.h"

namespace wild::campaign {
template<class Accept>
inline const Json *nearestCenter(const Json &game,double x,double z,Accept accept) {
    const Json *selected=nullptr;
    double best=0;
    for (const auto &s:game.at("structures")) {
        if (s.at("kind")!="center" || s.at("status")!="intact") continue;
        const double current=std::hypot(s.at("x").get<double>()-x,s.at("z").get<double>()-z);
        if (!selected || current<best || (current==best && s.at("id")<selected->at("id"))) {
            if (!accept(s)) continue;
            selected=&s;
            best=current;
        }
    }
    return selected;
}

inline const Json *nearestCenter(const Json &game,double x,double z) {
    return nearestCenter(game,x,z,[](const Json &){return true;});
}

// A tutorial action pause leaves the requested command available. Other
// pause owners still take priority. Never infer permissions from the UI.
struct Permissions {
    bool center, raid, peaceful, active;
    explicit Permissions(const Json &game)
        : center(activeCenter(game) != nullptr), raid(workforce::present(game,"raid")),
          peaceful(!raid && game.at("time") < workforce::model::calendar::daySeconds), active(!workforce::present(game,"result")) {
        for (const auto &p : game.at("pauses")) if (p != "tutorial-action") active = false;
    }
    bool buildCenter() const { return active && peaceful; }
    bool work() const { return buildCenter() && center; }
    bool defend() const { return active && center; }
};

inline bool attackable(const Json &animal, double now) {
    using workforce::present;
    const auto &status = animal.at("status");
    if (status == "gone" || status == "retreating" || animal.value("hitsRemaining",1) == 0 ||
        present(animal,"magicDown") || present(animal,"recovery") ||
        animal.value("fallRemaining",0.) > 0 || animal.value("magicStunUntil",0.) > now) return false;
    if (!present(animal,"magicImpact")) return true;
    const auto &hit = animal.at("magicImpact");
    return simtime::ticks(now)-simtime::ticks(present(hit,"impactAt") ? hit.at("impactAt") : hit.at("at"))>=500'000;
}

inline bool defenseUnlocked(const Json &game) {
    return game.at("day") > 1 || (game.at("day") >= 1 && game.at("time") >= workforce::model::calendar::daySeconds);
}

inline bool shieldReady(const Json &game,const Permissions &rules) {
    return defenseUnlocked(game) && rules.defend() && game.at("cooldowns").value("shield",0.)<=0;
}

// The HUD meter uses whole percentages. Only a full charge can display 100.
inline int energyPercent(double progress,double maximum) {
    if (!(maximum>0) || !(progress>0)) return 0;
    if (progress>=maximum) return 100;
    return std::clamp(int(progress*100./maximum),0,99);
}

inline bool blessingReady(const Json &game,const Permissions &rules) {
    return rules.defend() && workforce::present(game,"awakenings") &&
        game.at("awakenings").value("enabled",true) &&
        game.at("awakenings").value("progress",0.)>=workforce::model::blessing.maximum;
}

inline bool attackReady(const Json &game,const Permissions &rules) {
    if (!rules.defend() || !rules.raid || !defenseUnlocked(game)) return false;
    if (workforce::present(game,"guardianAttackStartedAt") &&
        simtime::ticks(game.at("elapsed"))-simtime::ticks(game.at("guardianAttackStartedAt")) <
            simtime::ticks(workforce::model::gestureEnd)) return false;
    for (const auto &spell:game.at("spells"))
        if (spell.at("kind")=="shield" && spell.at("remaining")==workforce::model::spellSeconds[0]) return false;
    return true;
}

inline Json defenseView(const Json &game, const Permissions &rules) {
    using workforce::present;
    using namespace workforce::model;
    const double now = game.at("elapsed");
    const bool defense = defenseUnlocked(game);
    const bool crops = game.at("day") >= 1;
    const double cooldown = game.at("cooldowns").value("shield",0.);
    const bool canBless = blessingReady(game,rules);
    const auto *reserved=canBless?dawn::reservedCrop(game):nullptr;
    Json out;
    for (auto key : {"effects","beasts","crops","blessings","repairs","capacity","cost"}) out[key] = Json::array();
    auto target = [&](const char *group, const Json &v, double radius, bool eligible = true) {
        out.at(group).push_back(Json::array({v.at("id"),v.at("x"),v.at("z"),radius,eligible}));
    };
    bool canHit = false;
    const char *names[] = {"shield","growth","multiply","attack"};
    for (const auto &effect : game.at("spells")) {
        const double left = effect.at("remaining");
        if (left <= 0) continue;
        const auto &kind = effect.at("kind");
        size_t i = 0;
        while (i < std::size(names) && kind != names[i]) ++i;
        if (i == std::size(names)) throw std::invalid_argument("Unknown spell");
        const auto seconds = spellSeconds[i];
        out.at("effects").push_back(Json::array({kind,effect.at("x"),effect.at("z"),effect.at("radius"),
                                                seconds-left,seconds}));
    }
    if (rules.raid && game.at("raid").contains("waveIndex"))
        out["waveIndex"] = game.at("raid").at("waveIndex");
    if (rules.raid) for (const auto &a : game.at("raid").at("animals")) {
        if (a.at("status") == "gone") continue;
        const bool available = attackable(a,now);
        canHit |= available;
        target("beasts",a,a.at("radius"),available);
        if (!present(a,"magicImpact")) continue;
        const auto &hit = a.at("magicImpact");
        if (!present(hit,"impactAt")) continue;
        const auto since=simtime::ticks(now)-simtime::ticks(hit.at("impactAt"));
        if (since>=0 && since<750'000) {
            const auto &p = hit.at("point");
            out.at("effects").push_back(Json::array({"attack",p.at("x"),p.at("z"),1.35,simtime::seconds(since),.75}));
        }
    }
    auto blessing = [&](const Json &v) {
        out.at("effects").push_back(Json::array({"blessing",v.at("x"),v.at("z"),.75,std::fmod(now,10.),10,
                                                v.at("id"),presentation::lightHeight(v),1.}));
    };
    for (const auto &p : game.at("plants")) {
        if (!p.at("alive").get<bool>()) continue;
        const bool blessed = present(p,"blessing");
        target("crops",p,.55,!blessed);
        if (blessed) blessing(p);
        else if (canBless && &p!=reserved) target("blessings",p,.55);
    }
    std::unordered_set<std::string> repairs;
    if (rules.work()) for (const auto &t : game.at("tasks"))
        if (t.at("kind") == "repair") repairs.emplace(t.at("targetId").get<std::string>());
    for (const auto &s : game.at("structures")) {
        const bool wall = s.at("kind") == "wall", intact = s.at("status") == "intact";
        if (present(s,"blessing") && intact) blessing(s);
        else if (canBless && wall && intact && s.at("hp") > 0) target("blessings",s,1);
        if (rules.work() && s.at("hp") < s.at("maxHp") && !repairs.count(s.at("id").get_ref<const std::string &>()))
            target("repairs",s,wall ? 1.2 : 1.);
    }
    const auto funds = std::max<std::int64_t>(0,workforce::coins(game.at("ledger"))-wageFloor);
    for (const auto &material : wallMaterials) {
        const auto price=material.price;
        out.at("capacity").push_back(funds/price);
        out.at("cost").push_back(price);
    }
    out["unlocked"] = Json::array({defense,crops,crops,defense});
    out["enabled"] = Json::array({shieldReady(game,rules),
        crops && rules.work(),crops && rules.work(),
        canHit && attackReady(game,rules)});
    out["cooldown"] = cooldown;
    out["canBless"] = canBless && (!reserved || !out.at("blessings").empty());
    if (canBless && !out.at("blessings").empty()) {
        // One source, before overlap with other fields. This is display data only.
        const auto &b = workforce::model::blessing;
        auto percent=[](double fraction) { return std::lround(100.*fraction); };
        out["blessingTerms"] = {
            {"growth",percent(workforce::Fertility::bonus(1,b.growth))},
            {"harvest",percent(workforce::Fertility::bonus(1,b.harvest))},
            {"wall",percent(b.wallReduction)}, {"neighbor",percent(b.neighborReduction)}
        };
    }
    out["canRepair"] = rules.work();
    out["canCenter"] = rules.buildCenter();
    out["canWall"] = rules.work();
    return out;
}

inline Json workdayView(const Json &game, Json actors) {
    const Permissions rules(game);
    const auto terms = workforce::model::terms;
    Json placed = {{"structures",Json::array()},{"plants",Json::array()}};
    auto append = [&](const char *group, const Json &entity, std::initializer_list<const char *> keys) {
        Json row = Json::object();
        for (auto key : keys) {
            const auto field = entity.find(key);
            if (field != entity.end()) row[key] = *field;
        }
        placed.at(group).push_back(std::move(row));
    };
    if (game.contains("villages") && game.at("villages").size()>1) {
        placed["villageLayout"]=Json::array();
        for (auto &v:game.at("villages")) for (auto &unit:v.at("buildings"))
            append("villageLayout",unit,{"key","x","z","yaw","radius"});
    }
    for (const auto &s : game.at("structures"))
        append("structures",s,{"x","z","yaw","kind","status","culture","material","hp","maxHp","gate","baseScaleX","gateTravel"});
    for (const auto &p : game.at("plants")) if (p.at("alive").get<bool>())
        append("plants",p,{"x","z","species","growth","alive"});
    auto defense=defenseView(game,rules);
    for (const auto &crate : game.at("crates")) {
        if (workforce::present(crate,"carrierId") || workforce::present(crate,"delivered")) continue;
        if (!placed.contains("crates")) placed["crates"]=Json::array();
        append("crates",crate,{"id","profile","x","z"});
        // An explicit null is the spatial owner's verdict. A normal drop
        // awaiting pickup still has a center and needs no construction hint.
        if (rules.buildCenter() && crate.contains("centerId") && crate.at("centerId").is_null())
            defense["unservedCrate"]=true;
    }
    const auto energy = workforce::present(game,"awakenings") ? game.at("awakenings").value("progress",0.) : 0.;
    const bool suggestPlanting = placed.at("plants").empty() && rules.work() &&
                                 dawn::canPlace(game,true,dawn::cheapestSeed());
    return {{"suggestPlanting",suggestPlanting},{"day",game.at("day")},{"nights",game.at("completedNights")},{"time",game.at("time")},
        {"elapsed",game.at("elapsed")},{"money",workforce::coins(game.at("ledger"))},{"center",rules.center},
        {"initialPreparation",game.value("initialPreparation",false)},
        {"hiring",workforce::contains(game.at("pauses"),"hiring")},
        {"extra",rules.center && game.at("hiringPaidDay")==game.at("day") && rules.peaceful &&
                 game.at("time")<std::max(terms.ends[0],terms.ends[1])},
        {"shiftEnds",terms.ends},
        {"dayClock",{workforce::model::calendar::dawnMinute,workforce::model::calendar::cycleSeconds}},
        {"wages",Json::array({terms.young,terms.older})},{"energy",energyPercent(energy,workforce::model::blessing.maximum)},
        {"raid",rules.raid},{"pauses",game.at("pauses")},{"workers",game.at("workers").size()},
        {"actors",std::move(actors)},{"result",game.at("result")},{"placed",std::move(placed)},
        {"defense",std::move(defense)}};
}
} // namespace wild::campaign
