#pragma once
#include "cultivation.h"
#include "micro-economy.h"
#include <numeric>

namespace wild::campaign::workforce {
// Keep the profile and fertility bonuses rational through pickup and delivery.
// Keep the spell share separate until delivery, even across a saved game.
inline void reap(Json &game,Json &worker,Json &plant,Fertility &index) {
    if (!plant.at("alive").get<bool>() || !plant.value("harvestRequested",false) ||
        plant.at("growth").get<double>()<duration(plant.at("species")) ||
        present(worker,"crateId") || present(plant,"blessing"))
        throw std::logic_error("Invalid ordinary harvest");
    const auto &profile=model::library(worker.at("profile").get_ref<const std::string &>());
    const auto &crop=model::cropSpec(plant.at("species"));
    const auto bonus=plant.value("harvestBonus",0.);
    if (!(bonus>=0 && bonus<=100) || std::floor(bonus)!=bonus) throw std::invalid_argument("Invalid harvest bonus");
    index.refresh(game);
    const auto &sources=index.neighbors(plant);
    const auto percent=std::lround(100.*Fertility::bonus(sources.size(),model::blessing.harvest));
    const auto passive=std::int64_t(crop.value)*percent/100;
    constexpr auto unit=model::harvestUnits;
    const auto multiplier=profile.bonus ? model::harvestNumerator : model::harvestDenominator;
    const auto amount=micro::picked(game,plant,crop.value*multiplier*(100+int(bonus))+unit*passive);
    const auto divisor=std::gcd(amount,unit);
    const Json value={{"n",std::to_string(amount/divisor)},{"d",std::to_string(unit/divisor)}};
    auto &next=game.at("nextId");
    const auto id="crate-"+std::to_string(next.get<std::uint64_t>());
    next=next.get<std::uint64_t>()+1;
    game.at("crates").push_back({{"id",id},{"sourcePlantId",plant.at("id")},{"species",plant.at("species")},
        {"x",worker.at("x")},{"z",worker.at("z")},{"value",value},{"profile",worker.at("profile")},
        {"carrierId",worker.at("id")},{"centerId",worker.at("centerId")},{"delivered",false},{"multiplyPower",nullptr}});
    if (!sources.empty()) {
        auto &crate=game.at("crates").back();
        crate["blessingBonus"]={{"n",std::to_string(passive)},{"d","1"}};
        crate["blessingPercent"]=percent;
        crate["blessingSourceIds"]=sources;
    }
    if (present(plant,"multiplyPower")) {
        game.at("crates").back()["multiplyPower"]=std::move(plant.at("multiplyPower"));
        plant.erase("multiplyPower");
    }
    plant["alive"]=false;
    plant["harvestRequested"]=false;
    plant["multiplyHarvest"]=false;
    worker["crateId"]=id;
    worker["status"]="carrying";
    publishEvent(game,{{"type","CropPicked"},{"targetId",plant.at("id")},{"workerId",worker.at("id")},{"crateId",id}});
}

inline void reap(Json &game,Json &worker,Json &plant) {
    Fertility index;
    reap(game,worker,plant,index);
}

inline std::int64_t positiveInteger(const Json &v) {
    const auto &s=v.get_ref<const std::string &>();
    std::int64_t result=0;
    const auto end=s.data()+s.size();
    const auto parsed=std::from_chars(s.data(),end,result);
    if (parsed.ec!=std::errc{} || parsed.ptr!=end || result<=0)
        throw std::invalid_argument("Invalid harvest amount");
    return result;
}

inline Json &cargo(Json &game,const Json &w) {
    for (auto &row:game.at("crates"))
        if (row.at("id")==w.at("crateId") && row.at("carrierId")==w.at("id") && !row.at("delivered").get<bool>()) return row;
    throw std::logic_error("Lost cargo");
}

inline void deliver(Json &game,Json &w,Json &crate) {
    if (w.at("crateId")!=crate.at("id") || w.at("id")!=crate.at("carrierId") ||
        w.at("centerId")!=crate.at("centerId") || crate.at("delivered")==true)
        throw std::logic_error("Invalid delivery");
    const auto &id=crate.at("id").get_ref<const std::string &>();
    const auto &value=crate.at("value");
    const auto amount=positiveInteger(value.at("n")),units=positiveInteger(value.at("d"));
    // Only the final posted transaction rounds up to whole coins.
    const auto bonus=power::settle(game,crate);
    const auto base=amount/units+(amount%units!=0);
    if (bonus>std::numeric_limits<std::int64_t>::max()-base) throw std::invalid_argument("Invalid harvest total");
    const auto income=base+bonus;
    post(game.at("ledger"),"deliver:"+id,income);
    micro::income(game,income);
    if (auto *today=dailyRecord(game)) {
        today->at("deliveryIds").push_back(id);
        (*today)["delivered"]=today->at("delivered").get<std::int64_t>()+income;
        (*today)["seedBasis"]=today->at("seedBasis").get<std::int64_t>()+model::cropSpec(crate.at("species")).cost;
    }
    crate["multiplyIncome"]={{"n",std::to_string(bonus)},{"d","1"}};
    crate["delivered"]=true;
    crate["carrierId"]=nullptr;
    w["crateId"]=nullptr;
    w["status"]="idle";
    w["deliveryApproach"]=nullptr;
    w["running"]=false;
    publishEvent(game,{{"type","CrateDelivered"},{"workerId",w.at("id")},{"targetId",id},{"species",crate.at("species")},
                       {"multiplyIncome",crate.at("multiplyIncome")}});
    auto &t=game.at("tutorial");
    const bool complete=t.at("step")=="observe" || t.at("step")=="harvest";
    if (complete && !t.value("harvestCompleted",false) && !t.value("basicSkipped",false))
        publishEvent(game,{{"type","TutorialCompleted"},{"workerId",w.at("id")},{"targetId",id}});
    t["harvestCompleted"]=true;
    if (complete) t["step"]="done";
}
} // namespace wild::campaign::workforce
