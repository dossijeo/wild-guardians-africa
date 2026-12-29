#pragma once
#include "worker-view.h"

namespace wild::campaign {
using Json = nlohmann::json;

inline const Json *activeCenter(const Json &game) {
    for (const auto &s : game.at("structures"))
        if (s.at("kind") == "center" && s.at("status") == "intact") return &s;
    return nullptr;
}

namespace walls {
inline bool standing(const Json &s) {
    return s.at("kind")=="wall" && s.at("status")=="intact" && s.at("hp")>0;
}

inline int refund(const Json &wall) {
    if (!standing(wall)) return 0;
    const double hp=wall.at("hp"),maximum=wall.at("maxHp");
    const int cost=wall.at("cost");
    // Upward rounding, even a fraction above a whole coin on a converted gate.
    const int whole=int(hp*cost/maximum);
    return std::min(cost,whole+int(std::fma(hp,double(cost),-whole*maximum)>0));
}

} // namespace walls

namespace dawn {
namespace model=workforce::model;

inline int cheapestSeed() {
    int seed=model::crops[0].cost;
    for (const auto &crop:model::crops) seed=std::min(seed,crop.cost);
    return seed;
}

// Once service has been resolved, a null center is a stranded asset, not
// a day's work. If the last center fell, rebuilding can restore service.
template<class Usable> inline bool anyProduce(const Json &game,Usable usable) {
    for (const auto &crate:game.at("crates"))
        if (!workforce::present(crate,"delivered") && usable(crate)) return true;
    for (const auto &p:game.at("plants"))
        if (p.at("alive")==true && !workforce::present(p,"blessing") && usable(p)) return true;
    return false;
}

inline bool hasProduce(const Json &game,bool center,const Json *excluded=nullptr) {
    return anyProduce(game,[&](const Json &row) {
        return &row!=excluded && (!center || workforce::present(row,"centerId"));
    });
}

// Keep enough cash for the first productive order after paying the crew.
// Only a standing center makes a wall refund available before sowing.
inline int startupCost(const Json &game,const Json *excluded=nullptr) {
    const bool center=activeCenter(game)!=nullptr;
    int seed=hasProduce(game,center,excluded)?0:cheapestSeed();
    if (center && seed) {
        for (const auto &s:game.at("structures")) {
            if (s.at("kind")!="wall") continue;
            seed=std::max(0,seed-walls::refund(s));
            if (!seed) break;
        }
    }
    return (center?0:model::centerPrice)+seed;
}

// The normal reserve remains in force for discretionary purchases. Never
// demand a second wage for restoring basic production in a paid shift.
inline bool canPlace(const Json &game,bool plant,int price) {
    const auto balance=workforce::coins(game.at("ledger"));
    if (balance<price) return false;
    if (balance-price>=model::wageFloor) return true;
    if (game.at("hiringPaidDay")!=game.at("day")) return false;
    if (plant) return price==cheapestSeed() && !hasProduce(game,true);
    return !activeCenter(game) && balance>=startupCost(game);
}

// A blessing consumes the harvest opportunity on its own plot. Only
// a sole productive plot can be indispensable. Test its removal without
// touching its worker, prepaid bonus, growth or awakening charge.
inline const Json *reservedCrop(const Json &game) {
    const auto balance=workforce::coins(game.at("ledger"));
    if (balance>=cheapestSeed()) return nullptr;
    for (const auto &p:game.at("plants")) {
        if (p.at("alive")!=true || workforce::present(p,"blessing") || !workforce::present(p,"centerId")) continue;
        return balance<startupCost(game,&p)?&p:nullptr;
    }
    return nullptr;
}
} // namespace dawn
} // namespace wild::campaign
