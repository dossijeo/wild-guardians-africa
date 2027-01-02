#pragma once
#include "worker-view.h"
#include <deque>
#include <string_view>

namespace wild::campaign::presentation {
// Session-local presentation history only. WGP1 may coalesce multiple confirmed
// steps before drawing one frame. Nothing here participates in a saved game.
class FieldEffects {
    using Json = workforce::Json;
    using Stride = workforce::model::Stride;
    struct Pose {
        const Stride *clip;
        double x, z, phase;
        bool arriving;
    };
    struct Burst {
        const char *kind;
        double x, z, birth, lifetime, parameter;
    };
    std::unordered_map<std::string,Pose> previous;
    std::deque<Burst> contacts, tracks;
    double elapsed = -1;

    static const std::string &key(const Json &v) { return v.get_ref<const std::string &>(); }
    static const Json *lookup(const Json &rows, const Json &id) {
        for (const auto &row:rows) if (row.at("id")==id) return &row;
        return nullptr;
    }
    static const Stride *stride(std::string_view model, std::string_view clip) {
        for (const auto &s:workforce::model::strides)
            if (clip==s.clip && model==s.model) return &s;
        return nullptr;
    }
    static void prune(std::deque<Burst> &rows,double now) {
        rows.erase(std::remove_if(rows.begin(),rows.end(),[&](const Burst &b){
            return now-b.birth>=b.lifetime || now<b.birth;
        }),rows.end());
    }
    void emit(const char *kind, const Json &p, double lifetime=.55) {
        if (contacts.size()==24) contacts.pop_front();
        contacts.push_back({kind,p.at("x"),p.at("z"),elapsed,lifetime,0});
    }
    void track(double x,double z,double birth,double yaw,double level) {
        if (tracks.size()==96) tracks.pop_front();
        if (std::isfinite(level) && level!=0)
            tracks.push_back({"ripple",x,z,birth,.85,level});
        else
            tracks.push_back({"dust",x,z,birth,1.6,yaw});
    }
    template<class Water>
    void observe(const std::string &id, Pose next, double yaw, double dt, Water water) {
        const auto it=previous.find(id);
        if (it==previous.end() || !next.clip || it->second.clip!=next.clip || !(dt>0)) return;
        const auto &prior=it->second;
        const double dx=next.x-prior.x, dz=next.z-prior.z, advance=next.phase-prior.phase;
        // Test the half-open interval (previous,current] on the unwrapped
        // movement clock. At most one cycle can pass in a confirmed quarter second.
        const auto &clip=*next.clip;
        if (!(advance>0 && advance<=clip.duration && dx*dx+dz*dz>1e-16)) return;
        for (int i=0;i<clip.count;++i) {
            const auto &m=clip.contacts[i];
            const double cycle=std::floor((prior.phase-m.time)/clip.duration)+1;
            const double at=cycle*clip.duration+m.time;
            if (!(at>prior.phase && at<=next.phase)) continue;
            const double u=(at-prior.phase)/advance, c=std::cos(yaw), s=std::sin(yaw);
            const double x=prior.x+dx*u+c*m.x+s*m.z, z=prior.z+dz*u-s*m.x+c*m.z;
            track(x,z,elapsed-dt*(1-u),yaw,water(x,z));
        }
    }

    // Audio and expressive contacts share the calibrated action crossings.
    // Use the target position, never the sound emitter at the worker's feet.
    void markers(const Json &game, const Json &reply, const Json &events) {
        for (auto name:{"sowAudio","waterAudio","harvestAudio"}) {
            const auto group=reply.find(name);
            if (group==reply.end()) continue;
            for (const auto &event:*group) {
                const auto &k=event.at("kind");
                const char *contact=k=="farm_sow"?"soil":k=="farm_seeds_drop"?"seed":k=="soil"?"splash":
                    k=="farm_harvest_pick" || k=="farm_plant_pull"?"leaf":k=="eco_item_pickup"?"lift":nullptr;
                if (!contact) continue;
                if (auto *p=lookup(game.at(k=="eco_item_pickup"?"crates":"plants"),event.at("targetId")))
                    emit(contact,*p);
            }
        }
        for (const auto &event:events) {
            const auto &type=event.at("type");
            if (type=="CropPicked" || type=="CrateDelivered") {
                const bool picked=type=="CropPicked";
                if (auto *p=lookup(game.at(picked?"plants":"crates"),event.at("targetId")))
                    emit(picked?"lift":"delivery",*p,picked?.55:.8);
            } else if (type=="CrateDropped") emit("drop",event.at("presentation"));
            else if (type=="RepairApplied") {
                const auto &p=event.at("presentation");
                emit("repair",p,.75);
                track(p.at("x"),p.at("z"),elapsed,p.value("yaw",0.),0);
            }
        }
    }
    // Continuous work effects resume at the current authored phase on load.
    // Discrete markers above, in contrast, never replay on load or on a seek.
    static void work(const Json &game,const Json &w,Json &out) {
        if (!workforce::present(w,"taskId")) return;
        const auto *task=lookup(game.at("tasks"),w.at("taskId"));
        if (!task) return;
        const auto &kind=task->at("kind");
        if (kind=="crate") return;
        const auto &profile=workforce::model::library(key(w.at("profile")));
        const auto &times=workforce::model::workTimes;
        const double left=w.at("actionRemaining").get<double>()*profile.speed;
        auto job=workforce::model::job(kind);
        if (kind=="initial") job=left>times.water ? workforce::model::Job{workforce::model::plant,times.plant}
                                                  : workforce::model::Job{workforce::model::water,times.water};
        const bool water=job.action==workforce::model::water, harvest=job.action==workforce::model::harvest;
        const double duration=water?4.3:harvest?3.9:3.5;
        const double remain=job.action==workforce::model::plant ? left-times.water:left;
        const double age=duration*std::clamp(1.-remain/job.seconds,0.,1.);
        if (age<(water?.52:harvest?.48:.56)) return;
        const auto *p=lookup(game.at(kind=="repair"?"structures":"plants"),task->at("targetId"));
        if (!p || (kind!="repair" && !p->value("alive",false))) return;
        out.push_back(Json::array({water?"pour":harvest?"reap":"dig",p->at("x"),p->at("z"),
                                   age,w.value("heading",0.),w.at("id")}));
    }
  public:
    template<class Water>
    void project(Json &reply,const Json &game,const Json &events,Water waterAt) {
        const double now=game.at("elapsed"), dt=now-elapsed;
        const bool continuous=elapsed>=0 && dt>=0 && dt<=.25+std::numeric_limits<double>::epsilon()*now;
        if (!continuous) { previous.clear(); contacts.clear(); tracks.clear(); }
        elapsed=now;
        prune(contacts,now);
        prune(tracks,now);
        const bool waterBiome=game.at("biome")!="volcanes" && game.at("biome")!="desierto";
        const bool raid=workforce::present(game,"raid");
        const auto water=[&](double x,double z){ return waterBiome ? double(waterAt(x,z)):0.; };
        Json field=Json::array();
        std::unordered_map<std::string,Pose> next;
        const auto &rows=reply.at("actors");
        next.reserve(rows.size());
        // Worker rows are emitted by Arrivals in contract order, skipping
        // everyone not yet admitted. Beast rows follow the visible workers.
        auto w=game.at("workers").begin();
        for (const auto &row:rows) {
            if (row.is_object()) {
                const auto &status=row.at("status");
                const char *clip=status=="walking"?"Walking":
                    status=="entering" || status=="retreating"?"Running":nullptr;
                if (!clip || row.contains("magicImpact")) continue;
                const auto &id=key(row.at("id"));
                Pose p{stride(key(row.at("species")),clip),row.at("x"),row.at("z"),row.at("motionPhase"),false};
                observe(id,p,row.at("heading"),dt,water);
                next.emplace(id,p);
                continue;
            }
            const auto &id=key(row[0]);
            while (w!=game.at("workers").end() && w->at("id")!=id) ++w;
            if (w==game.at("workers").end()) break;
            const auto &status=w->at("status");
            const auto &clip=key(row[2]);
            const bool arriving=status=="arriving" && !workforce::present(*w,"raidReturn");
            if (workforce::present(*w,"incapacitated") || workforce::present(*w,"gateWaiting") ||
                workforce::present(*w,"injury")) continue;
            const auto old=previous.find(id);
            if (old!=previous.end() && old->second.arriving && !raid &&
                (status=="idle" || status=="waiting" || status=="walking" || status=="acting"))
                emit("arrival",*w,.65);
            if (status=="acting" && field.size()<96) work(game,*w,field);
            const char *clock=clip=="walk"?"walkPhase":clip=="run"?"runPhase":clip=="carry"?"carryPhase":nullptr;
            if (!clock && !arriving) continue;
            Pose p{clock?stride(key(row[1]),clip):nullptr,row[3],row[4],clock?w->value(clock,0.):0.,arriving};
            observe(id,p,row[5],dt,water);
            next.emplace(id,p);
        }
        previous.swap(next);
        markers(game,reply,events);
        // Keep committed village contacts ahead of optional traces. Other
        // producers may already own some of the 24 stage directions.
        for (const auto &p:contacts) {
            auto &village=reply["village"];
            if (village.size()>=24) break;
            village.push_back(Json::array({p.kind,p.x,p.z,now-p.birth,p.lifetime}));
        }
        for (auto i=tracks.rbegin();i!=tracks.rend() && field.size()<96;++i)
            field.push_back(Json::array({i->kind,i->x,i->z,now-i->birth,i->parameter}));
        if (!field.empty()) reply["fieldFx"]=std::move(field);
    }
};
} // namespace wild::campaign::presentation
