#pragma once
#include "farm-power.h"
#include "fertility.h"

namespace wild::campaign::workforce {
inline double waterTolerance(const Json &plant,bool nearbyBlessing) {
    return model::cropSpec(plant.at("species")).tolerance*
        (1.+plant.value("toleranceBonus",0.)+(nearbyBlessing?model::blessing.waterTolerance:0.));
}
inline void markWaterDue(Json &plant,Json &slot,double tolerance) {
    slot["status"]="due";
    if (plant.value("nextTolerancePenalty",0.)!=0.) {
        slot["wait"]=tolerance*plant.at("nextTolerancePenalty").get<double>();
        plant["nextTolerancePenalty"]=0;
    }
}
inline bool growthBoundary(Json &game,Json &plant,bool water) {
    if (!water) {
        publishEvent(game,{{"type","CropMatured"},{"targetId",plant.at("id")}});
        auto &lesson=game.at("tutorial").at("step");
        if (lesson=="observe") lesson="harvest";
        requestHarvest(game,plant);
    }
    return enqueueFieldOnce(game,plant,water?"water":"harvest");
}

// Advance between the crop's own watering and desiccation boundaries.
// The first manual watering starts growth. A missed later one suspends it.
inline bool grow(Json &game,double seconds,Fertility &sources) {
    sources.refresh(game);
    bool queued=false;
    auto *today=dailyRecord(game);
    std::unordered_map<std::string_view,Json*> boosts;
    for (auto &effect:game.at("spells"))
        if (effect.at("kind")=="growth" && effect.at("remaining")>0)
            boosts.emplace(effect.at("targetPlantId").get_ref<const std::string &>(),&effect);
    for (auto &p:game.at("plants")) {
        if (!p.at("alive").get<bool>() || present(p,"blessing") || !present(p,"centerId")) continue;
        auto &schedule=p.at("water");
        const double total=duration(p.at("species"));
        double growth=p.at("growth");
        if (growth>=total) continue;
        if (today) (*today)["opportunity"]=today->at("opportunity").get<double>()+seconds/total;
        if (schedule.empty() || schedule.front().at("status")=="due") continue;
        const double before=growth;
        const auto count=sources.neighbors(p).size();
        const double passive=Fertility::bonus(count,model::blessing.growth);
        const double tolerance=waterTolerance(p,count!=0);
        Json *boost=nullptr;
        if (!boosts.empty()) {
            const auto found=boosts.find(p.at("id").get_ref<const std::string &>());
            if (found!=boosts.end()) boost=found->second;
        }
        const double bonus=boost ? .5*std::clamp(boost->at("power").at("intensity").get<double>(),0.,1.):0.;
        double extra=0;
        bool newWater=false;
        for (double left=seconds;left>1e-9;) {
            double dt=left;
            bool dry=false;
            Json *next=nullptr;
            for (auto &w:schedule) {
                if (w.at("status")=="due") {
                    dry=true;
                    dt=std::min(dt,tolerance-w.at("wait").get<double>());
                }
                if (!next && w.at("status")=="future") next=&w;
            }
            if (dt<=1e-9) break;
            const double rate=dry?1.:1.+bonus+passive;
            dt=std::min(dt,(total-growth)/rate);
            if (next) dt=std::min(dt,std::max(0.,(next->at("at").get<double>()-growth)/rate));
            for (auto &w:schedule)
                if (w.at("status")=="due") w["wait"]=w.at("wait").get<double>()+dt;
            growth+=dt*rate;
            if (!dry) extra+=dt*bonus;
            left-=dt;
            if (next && growth>=next->at("at").get<double>()-1e-9) {
                markWaterDue(p,*next,tolerance);
                newWater=true;
            }
            if (growth>=total-1e-9) {
                const bool due=std::any_of(schedule.begin(),schedule.end(),[](const auto &w){return w.at("status")=="due";});
                growth=due?total-1e-7:total;
                break;
            }
        }
        if (extra>0) power::recordGrowth(game,*boost,extra);
        if (today) (*today)["productive"]=today->at("productive").get<double>()+std::clamp(growth-before,0.,seconds)/total;
        p["growth"]=growth;
        if ((newWater || growth==total) && growthBoundary(game,p,newWater)) queued=true;
    }
    return queued;
}
inline bool grow(Json &game,double seconds) {
    Fertility index;
    return grow(game,seconds,index);
}
} // namespace wild::campaign::workforce
