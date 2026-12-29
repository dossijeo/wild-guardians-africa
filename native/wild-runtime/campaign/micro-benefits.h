#pragma once
#include "micro-economy.h"
#include <functional>

namespace wild::campaign::micro {
// The standalone controller has no spatial leases. In a live campaign the
// session owner releases exactly the satisfied irrigation task, not the crop.
using Notify=std::function<void(Json &,const Json &,const std::string *)>;

inline int firstDue(const Json &plant) {
    int index=0;
    for (const auto &slot:plant.at("water")) {
        if (slot.at("status")=="due") return index;
        ++index;
    }
    return -1;
}
inline const Json *irrigation(const Json &game,const Json &plant) {
    for (const auto &task:game.at("tasks"))
        if (task.at("targetId")==plant.at("id") && (task.at("kind")=="water" || task.at("kind")=="initial"))
            return &task;
    return nullptr;
}
inline bool availableWater(const Json &game,const Json &plant,bool canRelease) {
    const auto *task=irrigation(game,plant);
    if (!task) return firstDue(plant)>0;
    const bool initial=task->at("kind")=="initial";
    if (!workforce::present(*task,"workerId")) return !initial;
    if (!canRelease) return false;
    for (const auto &worker:game.at("workers")) {
        if (worker.at("id")!=task->at("workerId")) continue;
        if (worker.at("taskId")!=task->at("id")) return false;
        if (worker.at("status")=="walking") return !initial;
        if (worker.at("status")!="acting") return false;
        const auto &profile=workforce::model::library(worker.at("profile").get_ref<const std::string &>());
        const auto &times=workforce::model::workTimes;
        const double left=worker.at("actionRemaining").get<double>()*profile.speed;
        // Never skip sowing in the composite initial job. At and after pour
        // the farmer owns this slot, even if the visible stream has stopped.
        const double played=initial?times.initial-left-times.plant:times.water-left;
        return played>=0 && played<times.water*profile.markers.pour;
    }
    return false;
}
inline const char *unavailable(const Json &game,const Json &m,Effect effect,const Json &target,
                              bool canRelease,int expectedSlot=-1) {
    if (!available(m,effect)) return "limit";
    if (effect==Effect::coin)
        return workforce::coins(game.at("ledger"))==std::numeric_limits<std::int64_t>::max()?"limit":nullptr;
    if (effect==Effect::awakening) {
        if (!workforce::present(game,"awakenings") || !game.at("awakenings").value("enabled",true))
            return "target";
        return game.at("awakenings").value("progress",0.)+1.>workforce::model::blessing.maximum?"full":nullptr;
    }
    if (!workforce::present(target,"centerId") || !target.contains("water") || target.at("water").empty())
        return "target";
    const double growth=target.at("growth"),total=workforce::duration(target.at("species"));
    if (growth>=total) return "mature";
    const int due=firstDue(target);
    if (effect==Effect::water)
        return due<0 || (expectedSlot>=0 && due!=expectedSlot) || !availableWater(game,target,canRelease) ?
                "served":nullptr;
    if (due>=0) return "water";
    if (growth+5.>total) return "short";
    for (const auto &slot:target.at("water"))
        if (slot.at("status")=="future" && growth+5.>slot.at("at").get<double>()) return "short";
    return nullptr;
}

inline void advanceCrop(Json &game,Json &p,const Notify &notify) {
    const double growth=p.at("growth").get<double>()+5.;
    const bool mature=growth>=workforce::duration(p.at("species"));
    p["growth"]=growth;
    bool due=false;
    for (auto &slot:p.at("water")) {
        if (slot.at("status")!="future" || growth<slot.at("at").get<double>()) continue;
        workforce::Fertility sources;
        sources.refresh(game);
        workforce::markWaterDue(p,slot,workforce::waterTolerance(p,!sources.neighbors(p).empty()));
        due=true;
        break;
    }
    if ((due || mature) && workforce::growthBoundary(game,p,due) && notify) notify(game,p,nullptr);
}
inline void waterCrop(Json &game,Json &p,int index,const Notify &notify) {
    const auto *task=irrigation(game,p);
    if (task) {
        // This ID must outlive removal and compaction of the task array.
        const auto id=task->at("id").get<std::string>();
        if (notify) notify(game,p,&id);
        else {
            auto &tasks=game.at("tasks");
            tasks.erase(std::find_if(tasks.begin(),tasks.end(),[&](const Json &t){return t.at("id")==id;}));
        }
    }
    workforce::satisfyWater(game,p,p.at("water").at(size_t(index)),nullptr);
    if (firstDue(p)>=0 && workforce::enqueueFieldOnce(game,p,"water") && notify) notify(game,p,nullptr);
}
inline void apply(Json &game,Json &m,const Definition &d,Json &target,const Notify &notify) {
    switch (d.effect) {
    case Effect::coin:
        workforce::settleHud(game,m.at("ticket").at("id"),1);
        break;
    case Effect::awakening: {
        auto &progress=game.at("awakenings").at("progress");
        progress=progress.get<double>()+1.;
        if (progress==workforce::model::blessing.maximum)
            workforce::publishEvent(game,{{"type","AwakeningReady"}});
        break;
    }
    case Effect::growth:advanceCrop(game,target,notify);break;
    case Effect::water:waterCrop(game,target,m.at("waterIndex").get<int>(),notify);break;
    }
    auto &count=m.at(counter(d.effect));
    count=count.get<int>()+1;
    if (auto *today=workforce::dailyRecord(game)) {
        (*today)["eventsCompleted"]=today->at("eventsCompleted").get<int>()+1;
        // Count these for the daily report but never award them twice at dawn.
        (*today)["microBenefitsPaid"]=today->value("microBenefitsPaid",0)+1;
    }
}
} // namespace wild::campaign::micro
