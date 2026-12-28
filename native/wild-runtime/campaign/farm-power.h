#pragma once
#include "entity-state.h"
#include "shift.h"
#include "../simulation-time.h"
#include "view.h"

namespace wild::campaign::workforce::power {
// JS checkpoints use rational shares and a different daily ledger. Do not
// import them as fresh quotas or defer a format error until the next delivery.
inline void checkCheckpoint(const Json &game) {
    auto reject=[] { throw std::invalid_argument("Incompatible agricultural power checkpoint"); };
    if (present(game,"agriculturalPower") && !game.at("agriculturalPower").at("days").empty()) reject();
    const bool native=game.contains("wildSession") && present(game,"nativePowers");
    auto check=[&](const Json &share,const char *kind) {
        if (!native || !share.at("amount").is_number()) reject();
        const auto day=std::to_string(share.at("day").get<int>());
        const auto &days=game.at("nativePowers");
        if (!days.contains(day) || !days.at(day).contains(kind)) reject();
    };
    for (const auto &p:game.at("plants")) {
        if (present(p,"growthPowerCommitted") || (!native && present(p,"nativeGrowthCommitted"))) reject();
        if (present(p,"multiplyHarvest") && !present(p,"multiplyPower")) reject();
        if (present(p,"multiplyPower")) check(p.at("multiplyPower"),"multiply");
    }
    for (const auto &crate:game.at("crates"))
        if (present(crate,"multiplyPower")) check(crate.at("multiplyPower"),"multiply");
    for (const auto &spell:game.at("spells"))
        if (spell.at("kind")=="growth" || spell.at("kind")=="multiply") {
            if (!present(spell,"targetPlantId") || !present(spell,"power")) reject();
            check(spell.at("power"),spell.at("kind")=="growth"?"growth":"multiply");
        }
}

inline Json &account(Json &game,int day,const std::string &kind) {
    return game["nativePowers"][std::to_string(day)][kind];
}

// Eligibility is shared with the guide. Casts with no marginal benefit
// remain legal, but the guide must never recommend them.
inline bool availableTarget(const Json &game,const Json &p,bool boost) {
    if (!p.at("alive").get<bool>() || present(p,"blessing") ||
        (boost && p.at("growth")>=duration(p.at("species")))) return false;
    const double x=p.at("x"),z=p.at("z");
    for (const auto &other:game.at("spells")) {
        if (other.at("remaining")<=0) continue;
        const double distance=std::hypot(other.at("x").get<double>()-x,other.at("z").get<double>()-z);
        if (present(other,"targetPlantId") ? other.at("targetPlantId")==p.at("id") || distance<1e-6 :
            distance<=other.at("radius").get<double>()) return false;
    }
    return true;
}
inline constexpr double scale=1e9;
inline double requestedPower(const Json &p,bool boost) {
    const auto &spec=model::farmPower;
    if (boost) return std::max(0.,std::round((spec.growthCap-p.value("nativeGrowthCommitted",0.))*scale)/scale);
    if (present(p,"multiplyHarvest") || present(p,"multiplyPower")) return 0.;
    return std::min<double>(model::cropSpec(p.at("species")).value,spec.multiplyCap);
}

// The marginal share of B*T/(B+T) is computed directly, avoiding a subtraction
// of two nearly equal totals. The budget and caps come from the game data.
inline std::string cast(Json &game,const std::string &kind,const std::string &id,const std::string &command) {
    if (!Permissions(game).work() || game.at("day")<1 || contains(game.at("commandIds"),command))
        return "rejected";
    const bool boost=kind=="growth";
    for (auto &p:game.at("plants")) {
        if (p.at("id")!=id || !p.at("alive").get<bool>()) continue;
        if (!availableTarget(game,p,boost)) return "rejected";
        const double x=p.at("x"),z=p.at("z");
        const int day=game.at("day");
        const auto &spec=model::farmPower;
        const double base=model::cropSpec(p.at("species")).value;
        const double prior=p.value("nativeGrowthCommitted",0.);
        const double request=requestedPower(p,boost);
        const double budget=boost?spec.growth:spec.multiply;
        auto &a=account(game,day,kind);
        if (a.is_null()) a={{"requested",0},{"committed",0},{"consumed",0},{"paid",0}};
        const double old=a.at("requested"), total=old+request;
        const double amount=request*(budget/(budget+old))*(budget/(budget+total));
        const double seconds=model::spellSeconds[boost?1:2];
        Json share={{"day",day},{"amount",amount},{"intensity",amount/(boost?spec.referenceGrowth:base)},{"benefited",amount>0}};
        auto &next=game.at("nextId");
        const auto spell="spell-"+std::to_string(next.get<std::uint64_t>());
        next=next.get<std::uint64_t>()+1;
        a["requested"]=total;
        a["committed"]=budget*total/(budget+total);
        if (boost) p["nativeGrowthCommitted"]=std::min(spec.growthCap,
            (std::round(prior*scale)+std::ceil(amount*scale))/scale);
        else if (amount>0) {
            p["multiplyPower"]=share;
            p["multiplyHarvest"]=true;
        }
        game.at("commandIds").push_back(command);
        game.at("spells").push_back({{"id",spell},{"kind",kind},{"x",x},{"z",z},{"radius",.65},
                                     {"targetPlantId",id},{"remaining",seconds},{"power",share}});
        publishEvent(game,{{"type","SpellActivated"},{"commandId",command},{"spellId",spell},{"kind",kind},
                           {"x",x},{"z",z},{"targetId",id},{"targetPlantId",id},{"duration",seconds},
                           {"benefited",amount>0},{"power",share},{"simulationDay",day},{"presentation",{{"elapsed",game.at("elapsed")}}}});
        return {};
    }
    return "target-unavailable";
}

inline void elapse(Json &game,double seconds) {
    auto &effects=game.at("spells");
    if (seconds<=0) return;
    const auto elapsed=simtime::ticks(seconds);
    auto decay=[elapsed](Json &v) { return lifetime::elapse(v,elapsed); };
    if (present(game,"cooldowns") && game.at("cooldowns").value("shield",0.)>0)
        decay(game.at("cooldowns").at("shield"));
    if (effects.empty()) return;
    for (auto &effect:effects) {
        if (effect.at("kind")=="shield") {
            decay(effect.at("remaining"));
            continue;
        }
        if (!present(effect,"targetPlantId")) continue;
        auto &left=effect.at("remaining");
        if (decay(left)) publishEvent(game,{{"type","AgriculturalSpellEnded"},{"spellId",effect.at("id")},
            {"kind",effect.at("kind")},{"targetPlantId",effect.at("targetPlantId")},
            {"growthSecondsAdded",effect.value("growthSecondsAdded",0.)},{"remainingSeconds",0}});
    }
    effects.erase(std::remove_if(effects.begin(),effects.end(),[](const auto &e){
        return (present(e,"targetPlantId") || e.at("kind")=="shield") && e.at("remaining")==0;
    }),effects.end());
}

inline void recordGrowth(Json &game,Json &spell,double extra) {
    const auto &power=spell.at("power");
    const double added=spell.value("growthSecondsAdded",0.);
    const double next=std::min(added+extra,power.at("amount").get<double>());
    spell["growthSecondsAdded"]=next;
    auto &used=account(game,power.at("day"),"growth").at("consumed");
    used=used.get<double>()+(next-added);
}

// The crate carries the original day's entitlement. Only a completed delivery
// earns whole coins, with its fractional remainder available to the next crate.
inline std::int64_t settle(Json &game,Json &crate) {
    if (!present(crate,"multiplyPower")) return 0;
    const auto &power=crate.at("multiplyPower");
    auto &a=account(game,power.at("day"),"multiply");
    const double next=a.at("consumed").get<double>()+power.at("amount").get<double>();
    if (present(crate,"multiplyPowerSettled") || !std::isfinite(next) || next<0 ||
        next>a.at("committed").get<double>()+1e-9 || next>model::farmPower.multiply+1e-9)
        throw std::logic_error("Invalid harvest power");
    const auto paid=std::int64_t(std::floor(next+1e-10));
    const auto bonus=paid-a.at("paid").get<std::int64_t>();
    if (bonus<0) throw std::logic_error("Harvest credit went backwards");
    a["consumed"]=next;
    a["paid"]=paid;
    crate["multiplyPowerSettled"]=true;
    return bonus;
}
} // namespace wild::campaign::workforce::power
