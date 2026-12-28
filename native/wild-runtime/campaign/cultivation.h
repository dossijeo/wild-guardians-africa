#pragma once
#include "farm-power.h"
#include "fertility.h"

namespace wild::campaign::workforce {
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
        const double tolerance=model::cropSpec(p.at("species")).tolerance*
            (1.+p.value("toleranceBonus",0.)+(count?model::blessing.waterTolerance:0.));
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
                (*next)["status"]="due";
                if (p.value("nextTolerancePenalty",0.)!=0.) {
                    (*next)["wait"]=tolerance*p.at("nextTolerancePenalty").get<double>();
                    p["nextTolerancePenalty"]=0;
                }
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
        if (newWater || growth==total) {
            const auto &id=p.at("id").get_ref<const std::string &>();
            const auto kind=newWater?"water":"harvest";
            const auto &tasks=game.at("tasks");
            if (growth==total) {
                publishEvent(game,{{"type","CropMatured"},{"targetId",id}});
                auto &lesson=game.at("tutorial").at("step");
                if (lesson=="observe") lesson="harvest";
                requestHarvest(game,p);
            }
            if (std::none_of(tasks.begin(),tasks.end(),[&](const auto &t){
                    return t.at("targetId")==id && t.at("kind")==kind;})) {
                enqueueTask(game,p.at("centerId"),kind,id);
                queued=true;
            }
        }
    }
    return queued;
}
inline bool grow(Json &game,double seconds) {
    Fertility index;
    return grow(game,seconds,index);
}
} // namespace wild::campaign::workforce
