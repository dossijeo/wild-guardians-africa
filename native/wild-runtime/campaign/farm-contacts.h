#pragma once
#include "arrival.h"
#include "crop-growth.h"
#include <string_view>

namespace wild::campaign::presentation {
// Previous samples belong only to this presentation session. A restore,
// time jump or new lease establishes a baseline without replaying contacts.
class FarmContacts {
    using Json=workforce::Json;
    using Phase=workforce::model::ContactPhase;
    struct Sample {
        std::string task,target;
        Phase phase;
        bool pickup,pull;
        double x,z;
        bool watering() const { return phase.action==workforce::model::water; }
        bool sowing() const { return phase.action==workforce::model::plant; }
        bool pouring() const {
            return watering() && phase.fraction>=phase.markers->pour && phase.fraction<phase.markers->end;
        }
    };
    using Entries=std::unordered_map<std::string,Sample>;
    Entries previous;
    simtime::Tick elapsed=0;

    static const std::string &key(const Json &v) { return v.get_ref<const std::string &>(); }
    // Build at most one index per target family, only when in use.
    struct Targets {
        const Json &items;
        std::unordered_map<std::string_view,const Json *> index;
        const Json *find(const std::string &id) {
            if (index.empty()) {
                index.reserve(items.size());
                for (const auto &item:items) index.emplace(key(item.at("id")),&item);
            }
            const auto found=index.find(id);
            return found==index.end()?nullptr:found->second;
        }
    };
    static void emit(Json &out,const std::string &worker,const Sample &s,const char *kind) {
        const char *group=s.watering()?"waterAudio":s.sowing()?"sowAudio":"harvestAudio";
        Json event={{"kind",kind},{"workerId",worker},{"taskId",s.task},{"targetId",s.target},{"x",s.x},{"z",s.z}};
        if (!s.watering() && !s.sowing()) event["phase"]=s.pickup?"crate":"harvest";
        out[group].push_back(std::move(event));
    }
    static void stop(Json &out,const std::string &id,const Sample &s) {
        if (s.watering() && !s.pouring()) return;
        emit(out,id,s,s.watering()?"can-stop":s.sowing()?"plant-stop":"contact-stop");
    }
    static void transition(Json &out,const std::string &id,const Sample &s,const Sample *prior,bool advancing) {
        const bool same=prior && prior->task==s.task && prior->target==s.target &&
            prior->phase.action==s.phase.action && prior->pickup==s.pickup && s.phase.fraction>=prior->phase.fraction;
        if (prior && !same) stop(out,id,*prior);
        if (s.watering()) {
            const bool before=same && prior->pouring();
            if (before && !s.pouring()) stop(out,id,*prior);
            if (!before && s.pouring()) emit(out,id,s,"can-start");
        } else if (!same) emit(out,id,s,s.sowing()?"plant-start":"contact-start");
        if (!same || !advancing) return;
        const auto crossed=[&](double at){return prior->phase.fraction<at && at<=s.phase.fraction;};
        const auto &m=*s.phase.markers;
        if (s.sowing()) {
            if (crossed(m.sow)) emit(out,id,s,"farm_sow");
            if (crossed(m.drop)) emit(out,id,s,"farm_seeds_drop");
        } else if (s.watering()) {
            if (s.pouring() && crossed(m.pour)) emit(out,id,s,"soil");
        } else if (crossed(m.pick)) {
            emit(out,id,s,s.pickup?"eco_item_pickup":s.pull?"farm_plant_pull":"farm_harvest_pick");
        }
    }
  public:
    Json project(const Json &game,const workforce::Arrivals &arrivals,Json &out) {
        const auto now=simtime::ticks(game.at("elapsed"));
        const bool paused=workforce::present(game,"result") || !game.at("pauses").empty();
        if (paused || now<elapsed || now-elapsed>simtime::ticks(.25)) {
            for (const auto &[id,s]:previous) stop(out,id,s);
            previous.clear();
        }
        const bool advancing=now>elapsed;
        elapsed=now;
        if (paused) return arrivals.visibleRows(game);
        Targets plants{game.at("plants"),{}},crates{game.at("crates"),{}};
        Entries next;
        auto rows=arrivals.visibleRows(game,[&](const Json &w,const Json *task,Phase phase) {
            const auto &id=key(w.at("id"));
            const auto it=previous.find(id);
            const auto *prior=it==previous.end()?nullptr:&it->second;
            if (!task || !phase.markers) {
                // Let an existing pickup finish while that same box is carried.
                if (prior && prior->pickup && w.at("status")=="carrying" &&
                    !workforce::present(w,"gateWaiting") && !workforce::present(w,"incapacitated") &&
                    workforce::present(w,"crateId") && w.at("crateId")==prior->target) {
                    const auto *box=crates.find(prior->target);
                    if (box && box->at("delivered")==false && box->at("carrierId")==id)
                        next.insert(previous.extract(it));
                }
                return;
            }
            const bool pickup=task->at("kind")=="crate";
            const auto &target=key(task->at("targetId"));
            const auto *item=(pickup?crates:plants).find(target);
            if (!item) return;
            bool pull=false;
            if (pickup) {
                if (item->at("delivered")==true || workforce::present(*item,"carrierId")) return;
            } else {
                if (item->at("alive")!=true) return;
                if (phase.action==workforce::model::harvest) {
                    const auto &species=key(item->at("species"));
                    if (!item->value("harvestRequested",false) || item->at("growth")<growthSeconds(species)) return;
                    pull=species=="batata" || species=="yuca";
                }
            }
            Sample s{key(task->at("id")),target,phase,pickup,pull,w.at("x"),w.at("z")};
            transition(out,id,s,prior,advancing);
            if (prior) previous.erase(it);
            next.emplace(id,std::move(s));
        });
        for (const auto &[id,s]:previous) stop(out,id,s);
        previous=std::move(next);
        return rows;
    }
};
} // namespace wild::campaign::presentation
