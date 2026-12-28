#pragma once
#include "shift.h"
#include "entity-state.h"
#include "view.h"
#include "placement.h"

namespace wild::campaign::workforce {
inline bool repairable(const Json &s) {
    return ((s.at("kind")=="center" || s.at("kind")=="wall") && s.at("status")=="intact" && s.at("hp")>0) ||
           (s.at("kind")=="wall" && s.at("status")=="ruined" && s.at("hp")==0);
}

// Repairs settle once, at the end of the service. In particular a queued
// order cannot spend tomorrow's wages after another purchase intervenes.
inline std::int64_t repairPrice(const Json &target) {
    const double hp=target.at("hp"), maximum=target.at("maxHp");
    const auto price=target.at("cost").get<int>();
    if (target.value("status","")=="ruined" && hp==0 && maximum>0 && price>0) return price;
    if (!(hp>0 && hp<=maximum && std::isfinite(maximum)) || price<0)
        throw std::invalid_argument("Invalid structure condition");
    // For a center each whole coin corresponds to exactly 0.75 HP. Count
    // intact units first: maximum-hp can erase damage just below a boundary.
    if (!price || hp==maximum) return 0;
    const auto intact=std::floor(hp/(maximum/price));
    return price-std::int64_t(intact);
}

inline const char *repairBudget(const Json &game,std::int64_t price) {
    const auto money=coins(game.at("ledger"));
    if (money<price) return "Fondos insuficientes";
    if (money-price<std::min(model::terms.young,model::terms.older))
        return "Mañana necesita manos: guarda tus últimas 30 monedas para contratar.";
    return "";
}

inline std::string requestRepair(Json &game,const std::string &target,const std::string &command) {
    if (!Permissions(game).work()) return "Esta acción no está disponible ahora";
    if (contains(game.at("commandIds"),command) || game.at("ledger").at("entries").contains(command))
        return "rejected";
    for (const auto &s:game.at("structures")) {
        if (s.at("id")!=target) continue;
        if (s.at("hp")==s.at("maxHp")) return "No necesita reparación";
        const auto *owner=nearestCenter(game,s.at("x"),s.at("z"));
        if (!owner || !repairable(s))
            return "Esta acción no está disponible ahora";
        const auto *reason=repairBudget(game,repairPrice(s));
        if (*reason) return reason;
        game.at("commandIds").push_back(command);
        const auto &tasks=game.at("tasks");
        if (std::none_of(tasks.begin(),tasks.end(),[&](const auto &t){
            return t.at("kind")=="repair" && t.at("targetId")==target;
        })) enqueueTask(game,owner->at("id"),"repair",target);
        publishEvent(game,{{"type","RepairRequested"},{"targetId",target}});
        return {};
    }
    return "target-unavailable";
}

inline void completeRepair(Json &game,const Json &worker,const Json &task,Json &target) {
    const auto price=repairPrice(target);
    if (*repairBudget(game,price)) {
        publishEvent(game,{{"type","RepairCancelled"},{"targetId",target.at("id")},{"reason","hiring-reserve"}});
        return;
    }
    const auto status=target.at("status");
    if (status=="ruined" && !rebuildWall(game,target)) {
        publishEvent(game,{{"type","RepairCancelled"},{"targetId",target.at("id")},{"reason","obstructed"}});
        return;
    }
    const auto payment="repair:"+task.at("id").get<std::string>();
    const auto before=target.at("hp");
    post(game.at("ledger"),payment,-price);
    if (auto *today=dailyRecord(game)) (*today)["repairs"]=today->at("repairs").get<std::int64_t>()+price;
    auto life=lifetime::read(target);
    life.restore();
    lifetime::write(target,life);
    publishEvent(game,{{"type","RepairApplied"},{"workerId",worker.at("id")},{"targetId",target.at("id")},
        {"repair",{{"taskId",task.at("id")},{"paymentId",payment},{"paidCoins",price},
                   {"previousHp",before},{"previousStatus",status},{"restoredHp",target.at("hp")},{"maxHp",target.at("maxHp")}}},
        {"presentation",{{"elapsed",game.at("elapsed")},{"x",worker.at("x")},{"z",worker.at("z")},
                         {"yaw",worker.at("heading")},{"structure",{{"x",target.at("x")},{"z",target.at("z")}}}}}});
}
} // namespace wild::campaign::workforce
