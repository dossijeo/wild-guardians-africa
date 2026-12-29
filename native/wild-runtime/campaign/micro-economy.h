#pragma once
#include "shift.h"
#include "worker-view.h"
#include "micro-catalog.h"
#include "../simulation-time.h"

namespace wild::campaign::micro {
using Json=nlohmann::json;
using simtime::second;
using simtime::Tick;
inline constexpr Tick rest=14*second;

inline Json &state(Json &game) {
    auto &m=game["wildMicro"];
    if (m.is_null()) {
        const auto seed=game.value("rng",1u)^0x6d2b79f5u;
        m={{"version",1},{"day",game.at("day")},{"rng",seed?seed:1u},{"serial",0},
           {"income",0},{"previousIncome",0},{"rewards",0},{"reserved",0},{"settled",0},
           {"economy",true},{"losses",false},{"ignored",0},{"remaining",rest},{"idle",0},
           {"tenths",0},{"wait",Json::object()},{"penalty",Json::object()},{"negative",Json::array()}};
    }
    return m;
}

// Only the ledger commit for a delivered crate adds to tomorrow's allowance.
inline void income(Json &game,std::int64_t amount) {
    auto &total=state(game).at("income");
    // All caps saturate at 800. No larger total is needed by these rules.
    total=std::min<std::int64_t>(800,total.get<int>()+std::min<std::int64_t>(800,amount));
}
inline int cap(const Json &m,bool reward) {
    return std::min(reward?5:2,m.at("previousIncome").get<int>()/(reward?100:400));
}
inline void cancel(Json &m) {
    if (m.erase("ticket")) m["remaining"]=rest;
}
inline void dawn(Json &game) {
    if (!game.contains("wildMicro")) return;
    auto &m=state(game);
    cancel(m);
    m["day"]=game.at("day");
    m["previousIncome"]=m.at("income");
    for (auto k:{"income","rewards","reserved","settled"}) m[k]=0;
}
inline int localCap(const Json &plant) {
    return int(workforce::model::cropSpec(plant.at("species")).value/200);
}
inline bool eligible(const Json &entity,bool wood) {
    if (wood) return entity.value("kind","")=="wall" && entity.value("material","")=="empalizada" &&
        entity.value("status","")=="intact" && entity.at("hp")>0;
    return entity.value("alive",false) && !workforce::present(entity,"blessing");
}
inline Json *anchor(Json &game,const Definition &d,const Json &id) {
    for (auto &row:game.at(d.wood?"structures":"plants"))
        if (row.at("id")==id && eligible(row,d.wood)) return &row;
    return nullptr;
}
// Return only the credit committed by this ticket, never the frame balance delta.
inline int settle(Json &game,Json &m,const Definition &d,Json &target,bool completed) {
    int ignored=m.at("ignored");
    m["ignored"]=completed?std::max(0,ignored-1):std::min(1000,ignored+1);
    if (!m.at("economy").get<bool>()) return 0;
    if (completed) {
        if (auto *today=workforce::dailyRecord(game))
            (*today)["eventsCompleted"]=today->at("eventsCompleted").get<int>()+1;
        if (d.effect==Effect::coin && m.at("rewards")<cap(m,true)) {
            workforce::settleHud(game,m.at("ticket").at("id"),1);
            m["rewards"]=m.at("rewards").get<int>()+1;
            return 1;
        }
    } else if (d.effect==Effect::harvestLoss && m.at("losses")==true && !target.contains("microLoss")) {
        const int used=m.at("reserved"),loss=std::min(localCap(target),cap(m,false)-used);
        if (loss>0) {
            target["microLoss"]=loss;
            m["reserved"]=used+loss;
        }
    }
    return 0;
}

// A loss follows the living crop across dawn. Apply today's cap once, after
// ordinary bonuses, without reducing or scaling the separate magic payment.
inline std::int64_t picked(Json &game,Json &plant,std::int64_t amount) {
    if (!plant.contains("microLoss")) return amount;
    auto &m=state(game);
    const int used=m.at("settled"),loss=std::min(plant.at("microLoss").get<int>(),cap(m,false)-used);
    plant.erase("microLoss");
    if (loss<=0) return amount;
    m["settled"]=used+loss;
    workforce::publishEvent(game,{{"type","MicroeventLoss"},{"targetId",plant.at("id")},{"delta",-loss}});
    constexpr auto unit=workforce::model::harvestUnits;
    return (amount/unit + (amount%unit!=0) - loss)*unit;
}
} // namespace wild::campaign::micro
