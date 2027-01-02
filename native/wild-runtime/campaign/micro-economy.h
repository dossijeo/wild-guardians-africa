#pragma once
#include "shift.h"
#include "cultivation.h"
#include <array>
#include <string>
#include "micro-catalog.h"
#include "../simulation-time.h"

namespace wild::campaign::micro {
using Json=nlohmann::json;
using simtime::second;
using simtime::Tick;
inline constexpr Tick rest=25*second;
inline void counters(Json &m) {
    m["awakening"]=0;
    m["growth"]=0;
    m["watering"]=0;
    m["ignored"]=0;
}
inline void initialize(Json &m) {
    m["version"]=2;
    m.erase("negative");
    m.erase("penalty");
    counters(m);
    m["seen"]=m.at("serial")>0;
    m["learned"]=0;
    m["shown"]=0;
    m["failures"]=Json::object();
    m["recent"]=Json::array();
    m["emergencyGap"]=2;
    m["losses"]=false;
}

inline Json &state(Json &game) {
    auto &m=game["wildMicro"];
    if (m.is_null()) {
        const auto seed=game.value("rng",1u)^0x6d2b79f5u;
        m={{"version",1},{"day",game.at("day")},{"rng",seed?seed:1u},{"serial",0},
           {"income",0},{"previousIncome",0},{"rewards",0},{"reserved",0},{"settled",0},
           {"economy",true},{"losses",false},{"ignored",0},{"remaining",0},{"idle",0},
           {"tenths",0},{"wait",Json::object()}};
        initialize(m);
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
    const int sales=m.at("previousIncome");
    return reward?std::clamp(sales/100,1,5):std::min(2,sales/400);
}
inline const char *counter(Effect effect) {
    switch (effect) {
    case Effect::coin:return "rewards";
    case Effect::awakening:return "awakening";
    case Effect::growth:return "growth";
    case Effect::water:return "watering";
    }
    return "";
}
inline int used(const Json &m) {
    return m.at("rewards").get<int>()+m.at("awakening").get<int>()+
           m.at("growth").get<int>()+m.at("watering").get<int>();
}
inline bool available(const Json &m,Effect effect) {
    const int allowance=effect==Effect::coin?cap(m,true):effect==Effect::water?1:2;
    return used(m)<6 && m.at(counter(effect))<allowance;
}
inline void cancel(Json &m,Tick spacing=rest) {
    if (m.erase("ticket")) {
        m["remaining"]=spacing*(m.at("ignored")>=2?2:1);
        m.erase("waterIndex");m.erase("legacyTicket");
    }
}
inline void dawn(Json &game) {
    if (!game.contains("wildMicro")) return;
    auto &m=state(game);
    if (m.at("ignored")>=2) m["remaining"]=m.at("remaining").get<Tick>()/2;
    counters(m);
    // Daily balances roll over independently of the current interaction.
    if (m.contains("ticket") && !m.at("ticket").contains("issuedDay"))
        m["ticket"]["issuedDay"]=m.at("day");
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
// Keep legacy obligations attached to the original crop until harvest.
// New sessions cannot create a fresh reservation.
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
