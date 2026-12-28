#pragma once
#include "shift.h"
#include "worker-view.h"

namespace wild::campaign::workforce {
// Advance between the crop's own watering and desiccation boundaries.
// The first manual watering starts growth. A missed later one suspends it.
inline bool grow(Json &game,double seconds) {
    bool queued=false;
    auto *today=dailyRecord(game);
    for (auto &p:game.at("plants")) {
        if (!p.at("alive").get<bool>() || present(p,"blessing") || !present(p,"centerId")) continue;
        auto &schedule=p.at("water");
        const double total=duration(p.at("species"));
        double growth=p.at("growth");
        if (growth>=total) continue;
        if (today) (*today)["opportunity"]=today->at("opportunity").get<double>()+seconds/total;
        if (schedule.empty() || schedule.front().at("status")=="due") continue;
        const double before=growth;
        const auto spec=std::find_if(std::begin(model::crops),std::end(model::crops),
            [&](const auto &row){return p.at("species")==row.species;});
        if (spec==std::end(model::crops)) throw std::invalid_argument("Unknown crop species");
        const double tolerance=spec->tolerance*(1.+p.value("toleranceBonus",0.));
        bool newWater=false;
        for (double left=seconds;left>1e-9;) {
            double dt=left;
            Json *next=nullptr;
            for (auto &w:schedule) {
                if (w.at("status")=="due") dt=std::min(dt,tolerance-w.at("wait").get<double>());
                if (!next && w.at("status")=="future") next=&w;
            }
            if (dt<=1e-9) break;
            dt=std::min(dt,total-growth);
            if (next) dt=std::min(dt,std::max(0.,next->at("at").get<double>()-growth));
            for (auto &w:schedule)
                if (w.at("status")=="due") w["wait"]=w.at("wait").get<double>()+dt;
            growth+=dt;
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
} // namespace wild::campaign::workforce
