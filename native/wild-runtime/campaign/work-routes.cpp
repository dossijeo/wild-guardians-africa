#include "work-routes.h"
#include "worker-contact.h"
#include "leisure.h"
#include "entity-state.h"
#include "structure-goal.h"
#include "harvest.h"
#include "shift.h"
#include "repair.h"
#include "wall-defense.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include "placement.h"

extern "C" {
void nav_intent_reset();
int nav_intent_set_time(double);
int nav_intent_execution_begin();
int nav_intent_clock_commit(double,int);
int nav_intent_action_active(double);
int nav_intent_finish(double);
int nav_intent_plan_home(double,double,double,double,double);
void nav_intent_clear_changes();
}

namespace wild::campaign::workforce {
namespace {
using Key=std::uint64_t;
const std::string &name(const Json &item) { return item.get_ref<const std::string &>(); }
Key key(const Json &id) { return numericId(name(id)); }
double rank(Key n) {
    double scale=10;
    while (scale<=double(n)) scale*=10;
    return double(n)/scale;
}
bool onDuty(const Json &game,const Json &w) {
    if (present(w,"incapacitated") || w.at("contractDay")!=game.at("day") || present(w,"seekingShelter")) return false;
    for (size_t i=0;i<names.size();++i)
        if (w.at("profile")==names[i]) return game.at("time")<model::terms.ends[i%2];
    throw std::invalid_argument("Unknown shift");
}

void enterVillage(Json &w,Arrivals &arrivals,spatial::WorkerPlan &changes) {
    const auto &id=name(w.at("id"));
    if (arrivals.body(id)) changes.removeWorker(key(w.at("id")));
    // Removing the body releases its intent atomically. Finishing the route
    // first would leave a stationary obstacle in the following worker's way.
    arrivals.release(id);
    w["status"]="home";
    w.erase("toWorkCenter");
    w.erase("injury");
    w["gateWaiting"]=false;
    w["running"]=false;
    w["destinationId"]=nullptr;
    w.erase("nativeRouteAdmission");
}

bool available(const Json &w) {
    return present(w,"centerId") && !present(w,"taskId") &&
        (w.at("status")=="idle" || (w.at("status")=="arriving" && !present(w,"raidReturn")));
}

struct FieldJob {
    Json::iterator task;
    Json &target;
};
FieldJob currentJob(Json &game,const Json &w) {
    auto &tasks=game.at("tasks");
    auto t=std::find_if(tasks.begin(),tasks.end(),[&](const auto &job){return job.at("id")==w.at("taskId");});
    if (t==tasks.end() || t->at("workerId")!=w.at("id")) throw std::logic_error("Lost field job");
    if (t->at("kind")=="repair") {
        for (auto &row:game.at("structures"))
            if (row.at("id")==t->at("targetId") && repairable(row))
                return {t,row};
    } else if (t->at("kind")=="crate") {
        for (auto &row:game.at("crates"))
            if (row.at("id")==t->at("targetId") && !present(row,"carrierId") && !present(row,"delivered"))
                return {t,row};
    } else {
        for (auto &p:game.at("plants"))
            if (p.at("id")==t->at("targetId") && p.at("alive")==true && !present(p,"blessing")) return {t,p};
    }
    throw std::logic_error("Lost field target");
}

void beginWork(Json &game,Json &w) {
    if (nav_intent_action_active(double(key(w.at("id"))))!=1) throw std::logic_error("Incomplete service route");
    const auto [task,target]=currentJob(game,w);
    const auto &kind=task->at("kind");
    const auto &clips=model::library(name(w.at("profile")));
    const bool irrigation=kind=="initial" || kind=="water";
    if (irrigation || kind=="repair")
        w["heading"]=std::atan2(target.at("x").get<double>()-w.at("x").get<double>(),
                                target.at("z").get<double>()-w.at("z").get<double>());
    w["running"]=false;
    w["status"]="acting";
    w["actionRemaining"]=model::job(kind).seconds/clips.speed;
}

bool work(Json &game,Json &w,double seconds,std::unordered_set<std::string> &restored,Fertility &fertility) {
    if (!lifetime::elapse(w.at("actionRemaining"),simtime::ticks(seconds))) return false;
    auto [task,target]=currentJob(game,w);
    if (!restored.erase(name(w.at("id"))) && nav_intent_finish(double(key(w.at("id"))))!=1)
        throw std::logic_error("Lost field intent");
    if (task->at("kind")=="repair") {
        completeRepair(game,w,*task,target);
        w["status"]="idle";
    } else if (task->at("kind")=="harvest") {
        reap(game,w,target,fertility);
    } else if (task->at("kind")=="crate") {
        target["carrierId"]=w.at("id");
        target["centerId"]=w.at("centerId");
        w["crateId"]=target.at("id");
        w["status"]="carrying";
    } else {
        for (auto &slot:target.at("water")) if (slot.at("status")=="due") {
            satisfyWater(game,target,slot,&w);
            break;
        }
        w["status"]="idle";
    }
    game.at("tasks").erase(task);
    w["taskId"]=nullptr;
    return true;
}

const Json *destination(const Json &game,const Json &worker) {
    for (const auto &s:game.at("structures"))
        if (s.at("id")==worker.at("centerId") && s.at("kind")=="center" && s.at("status")=="intact") return &s;
    return nullptr;
}

} // namespace

WorkRoutes::WorkRoutes() { nav_intent_reset(); }
WorkRoutes::~WorkRoutes() { nav_intent_reset(); }

void WorkRoutes::prepareGates(const Json &game) {
    if (!gatesDirty) return;
    gates.clear();
    gateRows.clear();
    const auto &structures=game.at("structures");
    for (size_t i=0;i<structures.size();++i) {
        const auto &row=structures[i];
        const int model=walls::movingLeaf(row);
        if (!model || row.at("status")=="ruined") continue;
        const double scale=walls::materialOf(row.at("material")).gateScale;
        gates.emplace_back(key(row.at("id")),model,row.at("x"),row.at("z"),row.value("yaw",0.),
                           scale*row.value("baseScaleX",1.),scale);
        gates.back().travel=row.value("gateTravel",simtime::Tick{});
        gateRows.push_back(i);
    }
    gatesDirty=false;
}

void WorkRoutes::moveGates(Json &game,simtime::Tick dt) {
    for (size_t i=0;i<gates.size();++i) {
        auto &row=game.at("structures").at(gateRows[i]);
        if (row.at("status")!="intact") {
            if (row.at("status")=="ruined") gatesDirty=true;
            continue;
        }
        auto &gate=gates[i];
        const auto before=gate.travel;
        gate.advance(dt);
        if (before!=gate.travel) row["gateTravel"]=gate.travel;
    }
}

bool WorkRoutes::reserve(Json &w,std::uint64_t body,bool urgent,std::uint64_t *deniedBy) {
    const bool escaping=present(w,"seekingShelter") && w.at("status")=="returning";
    const bool restricted=present(w,"recovering") || present(w,"incapacitated");
    const bool outbound=w.at("status")=="arriving" || w.at("status")=="walking";
    const bool commute=!restricted && !present(w,"crateId") && !present(w,"raidReturn") &&
        (w.at("status")=="returning" || (outbound && w.value("toWorkCenter",false)));
    using spatial::WorkerPace;
    const auto pace=escaping?WorkerPace::flight:commute?WorkerPace::commute:urgent?WorkerPace::urgent:WorkerPace::walk;
    const auto &id=name(w.at("id"));
    spatial::WorkerRoute route{};
    Key blocker=0;
    const auto result=spatial::reserveWorkerRoute(key(w.at("id")),body,model::workerRadius,
                                                 restricted,present(w,"crateId"),w.at("runRemaining"),route,blocker,
                                                 pace,gates,!leisure::strolling(w));
    if (result==spatial::Reservation::invalid) throw std::logic_error("Invalid worker reservation");
    if (result!=spatial::Reservation::ready) {
        if (deniedBy) *deniedBy=blocker;
        if (blocker) wakeAfter.try_emplace(blocker,-1.);
        if (nav_intent_finish(double(key(w.at("id"))))!=1) throw std::logic_error("Lost worker proposal");
        return false;
    }
    const Trip trip{route,w.at("runPhase"),w.at("walkPhase"),w.at("carryPhase")};
    if (!trips.emplace(id,trip).second) throw std::logic_error("Duplicate worker trip");
    w.erase("nativeRouteAdmission");
    return true;
}

void WorkRoutes::carry(Json &game,Json &w,std::uint64_t body) {
    const auto *center=destination(game,w);
    if (!center) return;
    const auto &crate=cargo(game,w);
    const Json *source=&crate;
    if (present(crate,"sourcePlantId"))
        for (const auto &p:game.at("plants"))
            if (p.at("id")==crate.at("sourcePlantId")) { source=&p; break; }
    const auto hull=terrain::centerFootprint(*center,game.at("villages").front(),game);
    terrain::Point point;
    if (!spatial::servicePoint(hull,{source->at("x"),source->at("z")},.6,point))
        point=centerEntrance(game,*center);
    if (!spatial::proposeDelivery(key(w.at("id")),point[0],point[1]) || !reserve(w,body)) return;
    w["deliveryApproach"]={{"crateId",w.at("crateId")},{"centerId",w.at("centerId")},{"x",point[0]},{"z",point[1]}};
}

bool WorkRoutes::canWait(double x,double z) const {
    for (const auto &gate:gates)
        if (gate.sweeps(x,z,model::workerRadius)) return false;
    return true;
}

void WorkRoutes::approach(const Json &game,Json &w,std::uint64_t body,bool urgent) {
    const auto actor=key(w.at("id"));
    const auto *center=destination(game,w);
    if (!center) return;
    // An idle worker may also gather by a living crop. Keep its central
    // service point open and let the spatial owner veto every destination.
    const auto tryPoint=[&](terrain::Point at,double dx,double dz) {
        if (!canWait(at[0]+dx,at[1]+dz)) return false;
        return spatial::proposeFarmWalk(actor,at[0]+dx,at[1]+dz,at[0],at[1],model::workerRadius)
            && reserve(w,body,urgent);
    };
    for (const auto &p:game.at("plants")) {
        if (p.at("alive")!=true || p.at("centerId")!=w.at("centerId")) continue;
        const terrain::Point plant{p.at("x"),p.at("z")};
        const double angle=std::atan2(w.at("z").get<double>()-plant[1],w.at("x").get<double>()-plant[0]);
        for (double side:{1.,-1.,.5,-.5,1.5,-1.5}) {
            const double a=angle+side*1.5707963267948966;
            if (tryPoint(plant,1.85*std::cos(a),1.85*std::sin(a))) return;
        }
        break;
    }
    const auto door=centerEntrance(game,*center);
    // Gather to the sides first so the next arrival can reach the entrance.
    // The approach is valid only on the same accessible ground as the door.
    const double yaw=center->value("yaw",0.);
    const double c=std::cos(yaw),s=std::sin(yaw);
    for (double offset:{1.6,-1.6,.8,-.8,0.}) {
        if (tryPoint(door,s*offset,c*offset)) return;
    }
}

void WorkRoutes::resume(Json &game) {
    // Reservations are scoped to one world generation. Replan walking jobs
    // from the confirmed position, retaining all progress and the cargo owner.
    // Stationary work has already retired its movement slot. Keep the exclusive
    // workerId until the remaining duration completes, without a second lease.
    for (auto &w:game.at("workers")) {
        leisure::validate(w);
        const auto &status=w.at("status");
        if (w.contains("toWorkCenter") && (w.at("toWorkCenter")!=true ||
            (status!="arriving" && status!="walking") || !present(w,"centerId") ||
            present(w,"crateId") || present(w,"seekingShelter") || present(w,"raidReturn")))
            w.erase("toWorkCenter");
        if (status=="home" || status=="gone") continue;
        if (status=="waiting" && !present(w,"centerId")) {
            const auto &door=entrance(game,w);
            if (present(w,"taskId") || present(w,"crateId") || present(w,"nativeRouteAdmission") ||
                w.at("x")!=door.at("x") || w.at("z")!=door.at("z") || activeCenter(game) ||
                w.at("contractDay")!=game.at("day") || !w.at("centerId").is_null())
                throw std::invalid_argument("Invalid village wait");
            continue;
        }
        if (status=="acting") {
            currentJob(game,w);
            const double seconds=w.at("actionRemaining");
            if (!(seconds>0 && std::isfinite(seconds)) ||
                !restoredActions.emplace(name(w.at("id"))).second)
                throw std::invalid_argument("Invalid field action checkpoint");
        } else if (status=="walking") {
            // The assignment is a commitment. Only its path has expired.
            currentJob(game,w);
        } else if (status=="carrying") {
            cargo(game,w);
        } else if (status!="idle" && status!="arriving" && status!="returning")
            throw std::invalid_argument("Unsupported worker checkpoint");
    }
}

void WorkRoutes::interrupt(Json &w) {
    const auto &id=name(w.at("id"));
    if (trips.erase(id) || (w.at("status")=="acting" && !restoredActions.erase(id))) {
        if (nav_intent_finish(double(key(w.at("id"))))!=1) throw std::logic_error("Lost interrupted service");
        // A collision revokes a route between two users of the wave clock.
        if (w.at("status")=="returning" && nav_intent_clock_commit(1.,0)<0)
            throw std::runtime_error("Unconfirmed evacuation stop");
    }
}

// Dawn and the loss of a center rebuild the list of available jobs.
// Remove the old offers before those identifiers leave the campaign.
// Home routes and the physical owners of the fields remain live.
void WorkRoutes::retireOrders(const Json &game) {
    spatial::WorkerPlan retired;
    for (const auto &t:game.at("tasks")) retired.removeTask(key(t.at("id")));
    if (!retired.apply()) throw std::runtime_error("Old work orders still active");
}

void WorkRoutes::releaseJobs(Json &game,const std::string &id,bool removeTarget) {
    releaseJobs(game,id,removeTarget,nullptr);
}

void WorkRoutes::releaseJobs(Json &game,const std::string &id,bool removeTarget,const std::string *onlyTask) {
    // Release only jobs for the replaced object. All unrelated cargo and service
    // reservations keep their owner and their confirmed progress.
    auto &tasks=game.at("tasks");
    spatial::WorkerPlan plan;
    if (removeTarget) plan.removeTarget(key(id));
    auto matches=[&](const Json &t) {
        return t.at("targetId")==id && (!onlyTask || t.at("id")==*onlyTask);
    };
    for (const auto &t:tasks) {
        if (!matches(t)) continue;
        plan.removeTask(key(t.at("id")));
        if (!present(t,"workerId")) continue;
        for (auto &w:game.at("workers")) {
            if (w.at("id")!=t.at("workerId") || w.at("taskId")!=t.at("id")) continue;
            const bool traveling=trips.count(name(w.at("id")))>0;
            interrupt(w);
            for (auto field:{"taskId","taskApproach","path","destinationId","idleState"}) w[field]=nullptr;
            w["status"]=traveling?"arriving":"idle";
            w["actionRemaining"]=0.;
            w["running"]=false;
        }
    }
    releaseInterrupted(game);
    if (!plan.apply()) throw std::runtime_error("Cannot release field tasks");
    tasks.erase(std::remove_if(tasks.begin(),tasks.end(),matches),tasks.end());
}

void WorkRoutes::releaseInterrupted(Json &game) {
    // Stopping a worker can block another worker's reserved corridor.
    // Consume revocations before clearing the engine change list. Keep
    // cargo and home obligations, and return interrupted jobs to the pool.
    for (auto &w:game.at("workers")) {
        const auto trip=trips.find(name(w.at("id")));
        if (trip==trips.end() || !spatial::workerRouteInterrupted(key(w.at("id")),trip->second.route)) continue;
        interrupt(w);
        if (leisure::strolling(w)) leisure::settle(w);
        if (present(w,"taskId")) {
            currentJob(game,w).task->at("workerId")=nullptr;
            w["taskId"]=nullptr;
            w["taskApproach"]=nullptr;
            w["status"]="arriving";
        }
        w["running"]=false;
        w["path"]=nullptr;
        if (present(w,"crateId")) w.erase("deliveryApproach");
    }
}

void WorkRoutes::releaseCrop(Json &game,Json &p,bool removed) {
    const auto &id=name(p.at("id"));
    releaseJobs(game,id,removed);
    auto &spells=game.at("spells");
    auto onPlant=[&](const Json &s){return present(s,"targetPlantId") && s.at("targetPlantId")==id;};
    for (const auto &s:spells) if (onPlant(s))
        publishEvent(game,{{"type","AgriculturalSpellEnded"},{"spellId",s.at("id")},{"kind",s.at("kind")},
            {"targetPlantId",id},{"growthSecondsAdded",s.value("growthSecondsAdded",0.)},
            {"remainingSeconds",std::max(0.,s.at("remaining").get<double>())}});
    spells.erase(std::remove_if(spells.begin(),spells.end(),onPlant),spells.end());
    p["harvestRequested"]=false;
    p["multiplyHarvest"]=false;
    p.erase("multiplyPower");
    p.erase("microLoss");
    plotsChanged();
}

bool WorkRoutes::bless(Json &game,const std::string &id,const std::string &command) {
    if (id.empty() || !blessingReady(game,Permissions(game)) || contains(game.at("commandIds"),command) ||
        game.at("ledger").at("entries").contains(command)) return false;
    auto find=[&](const char *rows)->Json* {
        for (auto &row:game.at(rows)) if (row.at("id")==id) return &row;
        return nullptr;
    };
    Json *target=find("plants");
    const bool plant=target!=nullptr;
    if (plant) {
        if (target->at("alive")!=true || !(target->value("attackHitPoints",2.)>0) ||
            target==dawn::reservedCrop(game)) return false;
    } else {
        target=find("structures");
        if (!target || target->at("kind")!="wall" || target->at("status")!="intact" ||
            target->at("hp")<=0) return false;
    }
    auto &p=*target;
    if (present(p,"blessing")) return false;
    auto &a=game.at("awakenings");
    const int total=a.at("total").get<int>();
    if (total==std::numeric_limits<int>::max()) return false;
    const int ordinal=total+1;
    const char *kind=plant?"plant":"wall";
    Json source={{"id",id},{"kind",kind},{"x",p.at("x")},{"z",p.at("z")}};
    if (plant) {
        releaseCrop(game,p,false);
        const double wound=p.value("attackHits",0.)/p.value("attackHitPoints",2.);
        p["attackHits"]=wound*model::blessing.plantHitPoints;
        p["attackHitPoints"]=model::blessing.plantHitPoints;
        source["species"]=p.at("species");
        source["growth"]=p.at("growth");
    }
    p["blessing"]={{"version",1},{"ordinal",ordinal},{"day",game.at("day")},{"at",game.at("elapsed")}};
    a["total"]=ordinal;
    a["progress"]=0;
    game.at("commandIds").push_back(command);
    publishEvent(game,{{"type","BlessingApplied"},{"commandId",command},{"targetId",id},{"kind",kind},
        {"blessing",p.at("blessing")},{"presentation",{{"x",p.at("x")},{"z",p.at("z")},
            {"elapsed",game.at("elapsed")},{"source",std::move(source)}}}});
    return true;
}

// The last published pose is the cut. Discard the remaining service or
// travel time without advancing the clock or settling a delivery.
void WorkRoutes::seekShelter(Json &game,Arrivals &arrivals) {
    spatial::WorkerPlan plan;
    for (auto &w:game.at("workers")) {
        if (w.at("status")=="home" || w.at("status")=="gone") continue;
        const auto &id=name(w.at("id"));
        interrupt(w);
        if (present(w,"taskId")) {
            currentJob(game,w).task->at("workerId")=nullptr;
            w["taskId"]=nullptr;
        }
        if (present(w,"crateId")) {
            auto &crate=cargo(game,w);
            crate["carrierId"]=nullptr;
            crate["x"]=w.at("x");
            crate["z"]=w.at("z");
            w["crateId"]=nullptr;
            publishEvent(game,{{"type","CrateDropped"},{"targetId",crate.at("id")},
                               {"presentation",{{"x",crate.at("x")},{"z",crate.at("z")}}}});
        }
        for (auto field:{"taskApproach","deliveryApproach","idleState","path","destinationId"}) w[field]=nullptr;
        w["actionRemaining"]=0.;
        w["seekingShelter"]=true;
        w.erase("toWorkCenter");
        const auto &door=entrance(game,w);
        if (arrivals.pending(id) || (w.at("x")==door.at("x") && w.at("z")==door.at("z"))) {
            enterVillage(w,arrivals,plan);
            continue;
        }
        w.erase("nativeRouteAdmission");
        w["status"]="returning";
        w["running"]=!grounded(w);
        w["gateWaiting"]=false;
    }
    if (!plan.apply()) throw std::runtime_error("Worker retirement failed");
    restoreFlight(game,arrivals);
}

// Register confirmed bodies only. No cancellation, drops or new alarm.
void WorkRoutes::restoreFlight(Json &game,Arrivals &arrivals) {
    if (nav_intent_set_time(game.at("elapsed"))!=1) throw std::runtime_error("Alarm clock mismatch");
    spatial::WorkerPlan plan;
    wakeAfter.clear();
    for (const auto &w:game.at("workers")) {
        if (present(w,"taskId") || present(w,"crateId") || present(w,"idleState")) throw std::invalid_argument("Unreleased work");
        if (w.at("status")=="home" || w.at("status")=="gone") continue;
        if (w.at("status")!="returning" || !w.value("seekingShelter",false))
            throw std::invalid_argument("Invalid evacuation");
        const auto actor=key(w.at("id"));
        spatial::evacuateWorker(actor,arrivals.body(name(w.at("id"))),w.at("x"),w.at("z"));
        plan.worker(actor,key(w.at("centerId")),w.at("x"),w.at("z"),rank(actor),false);
    }
    if (!plan.apply()) throw std::runtime_error("Worker evacuation failed");
    nav_intent_clear_changes();
    changed();
}

// The wave has already moved the entire physical cohort. Consume worker
// poses at that same cut, including gate retirements, without a second tick.
void WorkRoutes::flightStep(Json &game,Arrivals &arrivals,double seconds,bool firstDash) {
    prepareGates(game);
    if (seconds>0) {
        moveGates(game,simtime::ticks(seconds));
        if (!trips.empty()) observe(game,arrivals,seconds);
        const auto dt=simtime::ticks(seconds);
        for (auto &w:game.at("workers")) if (recover(w,dt)) changed();
    }
    if (!dirty) return;
    dirty=false;
    for (auto &w:game.at("workers")) {
        if (w.at("status")!="returning" || grounded(w) || trips.count(name(w.at("id")))) continue;
        const auto &door=entrance(game,w);
        const auto actor=key(w.at("id"));
        const auto body=arrivals.body(name(w.at("id")));
        const auto plan=[&] {
            const int result=nav_intent_plan_home(double(actor),w.at("x"),w.at("z"),door.at("x"),door.at("z"));
            if (result<0) throw std::logic_error("Invalid alarm return");
            return result==1;
        };
        bool moving=false;
        if (plan()) {
            // Vary the first dash without drawing from the campaign RNG.
            // Never retry the gag if it would block the actual evacuation.
            const auto variation=actor*2654435761u+game.at("day").get<unsigned>();
            const double side=(variation&2?1.:-1.)*(1.4+.2*((variation>>3)%5));
            const bool bent=firstDash && variation%5 &&
                (spatial::bendWorkerReturn(actor,side) || spatial::bendWorkerReturn(actor,-side));
            moving=reserve(w,body);
            if (!moving && bent && plan()) moving=reserve(w,body);
            if (!moving && seconds==0) for (double offset:{-8.,8.}) {
                if (!plan()) break;
                if (!spatial::divertWorkerReturn(actor,offset)) {
                    if (nav_intent_finish(double(actor))!=1) throw std::logic_error("Lost alternate escape");
                } else if (reserve(w,body)) {
                    moving=true;
                    break;
                }
            }
        }
        // Rebinding cannot change the confirmed pose at the saved instant.
        if (firstDash || seconds>0) {
            w["gateWaiting"]=!moving;
            w["running"]=moving;
        }
        if (!moving) changed();
    }
    if (!trips.empty() && nav_intent_execution_begin()!=1) throw std::runtime_error("Cannot begin flight");
    if (nav_intent_clock_commit(1.,0)<0) throw std::runtime_error("Unconfirmed evacuation routes");
    nav_intent_clear_changes();
}

void WorkRoutes::leaveShelter(Json &game,Arrivals &arrivals,std::uint64_t &nextBody) {
    bool waiting=false;
    for (auto &w:game.at("workers")) {
        if (w.at("status")!="home" || !w.erase("seekingShelter") || !onDuty(game,w)) continue;
        if (!destination(game,w)) continue;
        const auto &door=entrance(game,w);
        w["x"]=door.at("x");
        w["z"]=door.at("z");
        w["status"]="arriving";
        arrivals.request(w);
        w["nativeRouteAdmission"]="pending-farm-arrival-resources";
        waiting=true;
    }
    if (!waiting) return;
    arrivals.admit(game.at("workers"),nextBody);
    changed();
}

void WorkRoutes::assign(Json &game,Arrivals &arrivals) {
    dirty=false;
    wakeAfter.clear();
    // Discretionary travel never owns a worker needed by a new shift,
    // a task or the evacuation. Revoke at the last confirmed position.
    // Count each shift once per assignment pass. Work in progress is still
    // pending until completed. Another village cannot hurry this crew.
    struct Load { size_t workers=0,tasks=0; bool pending=false; };
    std::unordered_map<Key,Load> load;
    for (const auto &t:game.at("tasks")) {
        auto &local=load[key(t.at("centerId"))];
        ++local.tasks;
        if (!present(t,"workerId")) local.pending=true;
    }
    const auto urgent=[&](const Json &w) {
        const auto center=load.find(key(w.at("centerId")));
        if (center==load.end() || !center->second.workers) return false;
        return double(center->second.tasks)/center->second.workers>model::runThreshold;
    };
    bool stopped=false;
    for (auto &w:game.at("workers")) {
        if (!present(w,"idleState")) continue;
        const bool availableNow=onDuty(game,w);
        if (!leisure::strolling(w)) {
            if (!availableNow) w["idleState"]=nullptr;
            continue;
        }
        leisure::Anchor a;
        if (availableNow && !load[key(w.at("centerId"))].pending && leisure::destination(game,w,a)) continue;
        interrupt(w);
        leisure::settle(w);
        if (!availableNow) w["idleState"]=nullptr;
        stopped=true;
    }
    if (stopped) releaseInterrupted(game);
    spatial::WorkerPlan plan;
    std::unordered_map<Key,Json*> people,jobs;
    std::unordered_map<Key,Key> owners;
    for (auto &w:game.at("workers")) {
        if (w.at("status")!="walking" || trips.count(name(w.at("id")))) continue;
        if (!onDuty(game,w)) {
            currentJob(game,w).task->at("workerId")=nullptr;
            w["taskId"]=nullptr;
            w["status"]="idle";
        } else owners.emplace(key(w.at("taskId")),key(w.at("id")));
    }
    for (auto &t:game.at("tasks")) {
        if (present(t,"workerId") && !owners.count(key(t.at("id")))) continue;
        const bool collection=t.at("kind")=="harvest" || t.at("kind")=="crate";
        if (t.at("kind")=="repair") {
            for (const auto &s:game.at("structures")) {
                if (s.at("id")!=t.at("targetId") || !repairable(s)) continue;
                const auto id=key(t.at("id"));
                jobs.emplace(id,&t);
                if (s.at("kind")=="wall") plan.solid(walls::solidGoal(s));
                else plan.center(centerGoal(s));
                plan.repair(id,key(t.at("centerId")),key(s.at("id")),t.at("created"),rank(id));
                break;
            }
            continue;
        }
        if (!collection && t.at("kind")!="initial" && t.at("kind")!="water") continue;
        const auto id=key(t.at("id"));
        jobs.emplace(id,&t);
        if (collection) {
            // The planner already accepts an order and a tie-break. An
            // explicit harvest has precedence, then original queue order.
            const bool preferred=t.at("kind")=="harvest" && t.value("preferred",false);
            const double created=t.at("created");
            plan.collection(id,key(t.at("centerId")),key(t.at("targetId")),
                            preferred ? -1. : created,preferred ? created : rank(id));
        } else plan.irrigation(id,key(t.at("centerId")),key(t.at("targetId")),t.at("created"),rank(id));
    }
    spatial::WorkerPlan retired;
    std::vector<Json*> carriers,returning;
    for (auto &w:game.at("workers")) {
        const auto &id=name(w.at("id"));
        const auto &status=w.at("status");
        if (present(w,"centerId") && status!="home" && status!="gone" && status!="returning" &&
            status!="fleeing" && status!="incapacitated" && onDuty(game,w))
            ++load[key(w.at("centerId"))].workers;
        if (trips.count(id) || status=="acting" || status=="home" || status=="gone" || grounded(w) ||
            (present(w,"incapacitated") && status!="returning")) continue;
        const auto actor=key(w.at("id"));
        if (status=="returning" || (status!="carrying" && !onDuty(game,w))) {
            const auto &door=entrance(game,w);
            // A contract may end while its owner is still inside the village.
            if (arrivals.pending(id) || (w.at("x")==door.at("x") && w.at("z")==door.at("z"))) {
                enterVillage(w,arrivals,retired);
                continue;
            }
            if (!arrivals.body(id)) throw std::logic_error("Missing returning body");
            w["status"]="returning";
            w.erase("toWorkCenter");
            w["running"]=false;
            plan.worker(actor,key(w.at("centerId")),w.at("x"),w.at("z"),rank(actor),false);
            returning.push_back(&w);
            continue;
        }
        if (!arrivals.body(id)) continue;
        if (status=="carrying") {
            plan.worker(actor,key(w.at("centerId")),w.at("x"),w.at("z"),rank(actor),false);
            carriers.push_back(&w);
            continue;
        }
        if (status!="walking" && !available(w)) continue;
        // A task can be claimed at the village gate, switching the worker
        // to "walking" immediately. Keep the first trip across replans and
        // saves, without treating a cancelled field job as a new departure.
        if (status=="arriving" && !present(w,"raidReturn")) {
            const auto &door=entrance(game,w);
            if (w.at("x")==door.at("x") && w.at("z")==door.at("z"))
                w["toWorkCenter"]=true;
        }
        people.emplace(actor,&w);
        plan.worker(actor,key(w.at("centerId")),w.at("x"),w.at("z"),rank(actor));
    }
    if (!retired.apply()) throw std::runtime_error("Worker cleanup failed");
    if (people.empty() && carriers.empty() && returning.empty()) return;
    for (const auto &p:game.at("plants")) {
        plan.crop(key(p.at("id")),p.at("x"),p.at("z"),p.at("alive"),p.at("species")=="platano");
    }
    for (const auto &row:game.at("crates"))
        plan.crate(key(row.at("id")),row.at("x"),row.at("z"),!present(row,"carrierId") && !present(row,"delivered"));
    std::vector<spatial::WorkerPlan::Assignment> selected;
    if (!plan.commit(selected,owners,gates,model::workerRadius)) throw std::runtime_error("Invalid worker plan");

    for (auto *w:carriers) carry(game,*w,arrivals.body(name(w->at("id"))));
    std::unordered_set<Key> waitingForPassage;
    for (auto [task,actor]:selected) {
        auto &w=*people.at(actor);
        auto &t=*jobs.at(task);
        const auto &id=name(w.at("id"));
        Key blocker=0;
        if (!reserve(w,arrivals.body(id),urgent(w),&blocker)) {
            // A colleague already in transit can clear this assignment.
            // wakeAfter retries after one diameter. Avoid committing a
            // long idle approach that would hide the worker until arrival.
            if (blocker && w.at("status")=="arriving") {
                for (const auto &other:trips) if (arrivals.body(other.first)==blocker) {
                    waitingForPassage.insert(actor);
                    break;
                }
            }
            continue;
        }
        w["status"]="walking";
        w["idleState"]=nullptr;
        w["taskId"]=t.at("id");
        t["workerId"]=id;
        t["blocked"]=false;
    }
    // An obligation that has become unreachable may be reassigned, but
    // never release it merely because the world generation changed.
    for (const auto &[task,actor]:owners) {
        auto &w=*people.at(actor);
        if (trips.count(name(w.at("id")))) continue;
        jobs.at(task)->at("workerId")=nullptr;
        w["status"]="idle";
        w.erase("toWorkCenter");
        w["taskId"]=nullptr;
        w["running"]=false;
        changed();
    }
    for (auto *w:returning) {
        const auto &door=entrance(game,*w);
        const auto proposed=nav_intent_plan_home(double(key(w->at("id"))),w->at("x"),w->at("z"),door.at("x"),door.at("z"));
        if (proposed<0) throw std::logic_error("Invalid return request");
        (*w)["gateWaiting"]=proposed!=1 || !reserve(*w,arrivals.body(name(w->at("id"))));
    }
    // Give productive work first choice. Only unassigned arrivals should
    // reserve space by the work center, in the same order as their contracts.
    for (auto &w:game.at("workers")) {
        const auto &id=name(w.at("id"));
        if (w.at("status")=="arriving" && people.count(key(w.at("id"))) && !trips.count(id) &&
            !waitingForPassage.count(key(w.at("id"))))
            approach(game,w,arrivals.body(id),!present(w,"raidReturn") && urgent(w));
    }
    for (auto &w:game.at("workers")) {
        if (!leisure::strolling(w) || trips.count(name(w.at("id")))) continue;
        const auto &s=w.at("idleState");
        leisure::Anchor a;
        if (!leisure::destination(game,w,a) || !canWait(s.at("x"),s.at("z")) ||
            !spatial::proposeFarmWalk(key(w.at("id")),s.at("x"),s.at("z"),a.x,a.z,model::workerRadius,a.radius) ||
            !reserve(w,arrivals.body(name(w.at("id"))))) leisure::settle(w);
    }
    if (!trips.empty() && nav_intent_execution_begin()!=1) throw std::runtime_error("Cannot begin farm motion");
    nav_intent_clear_changes();
}

void WorkRoutes::advanceMicros(Json &game,Arrivals &arrivals,std::uint64_t &nextBody,simtime::Tick delta) {
    using namespace simtime;
    if (!delta) return;
    if (nav_intent_set_time(game.at("elapsed"))!=1) throw std::runtime_error("Worker clock mismatch");
    while (delta>0) {
        const auto now=ticks(game.at("time"));
        Tick dt=std::min<Tick>(100'000,delta);
        for (double end:model::terms.ends) if (now<ticks(end)) dt=std::min(dt,ticks(end)-now);
        for (const auto &effect:game.at("spells")) {
            const auto remaining=ticks(effect.at("remaining"));
            if (remaining>0) dt=std::min(dt,remaining);
        }
        step(game,arrivals,nextBody,dt);
        power::elapse(game,seconds(dt));
        delta-=dt;
    }
}

void WorkRoutes::step(Json &game,Arrivals &arrivals,std::uint64_t &nextBody,simtime::Tick delta) {
    auto &workers=game.at("workers");
    auto &time=game.at("time"), &elapsed=game.at("elapsed");
    prepareGates(game);
    if (dirty) assign(game,arrivals);
    const auto at=simtime::seconds(simtime::plus(simtime::ticks(elapsed),delta));
    if (!spatial::advanceWorkers(at)) throw std::runtime_error("Invalid worker step at "+std::to_string(at));
    elapsed=at;
    const auto now=simtime::ticks(time);
    time=simtime::seconds(now+delta);
    for (double end:model::terms.ends) if (now+delta==simtime::ticks(end)) changed();
    const double seconds=simtime::seconds(delta);
    if (now<model::calendar::daySeconds*simtime::second && grow(game,seconds,fertility)) changed();
    moveGates(game,delta);
    for (auto &w:workers)
        if (w.at("status")=="idle" && available(w) && onDuty(game,w) && leisure::tick(game,w,delta)) changed();
    observe(game,arrivals,seconds);
    for (auto &w:workers) if (recover(w,delta)) changed();
    const auto before=nextBody;
    if (dirty) leaveShelter(game,arrivals,nextBody);
    arrivals.admit(workers,nextBody);
    if (before!=nextBody) changed();
}

void WorkRoutes::observe(Json &game,Arrivals &arrivals,double seconds) {
    auto &workers=game.at("workers");
    spatial::WorkerPlan retired;
    for (auto &w:workers) {
        if (w.at("status")=="acting") {
            if (work(game,w,seconds,restoredActions,fertility)) { gatesDirty=true; changed(); }
            continue;
        }
        const auto &id=name(w.at("id"));
        auto found=trips.find(id);
        if (found==trips.end()) continue;
        auto &trip=found->second;
        spatial::WorkerPose pose;
        if (!spatial::workerPose(trip.route,pose)) throw std::runtime_error("Lost worker route");
        if (!wakeAfter.empty()) {
            const auto retry=wakeAfter.find(arrivals.body(id));
            if (retry!=wakeAfter.end()) {
                if (retry->second<0) retry->second=trip.distance+2*model::workerRadius;
                if (pose.distance>=retry->second) {
                    wakeAfter.erase(retry);
                    changed();
                }
            }
        }
        trip.distance=pose.distance;
        w["x"]=pose.x; w["z"]=pose.z; w["heading"]=pose.yaw;
        w["runPhase"]=trip.run+pose.run;
        w["walkPhase"]=trip.walk+pose.walk;
        w["carryPhase"]=trip.carry+pose.carry;
        w["runRemaining"]=pose.remaining;
        w["running"]=pose.running;
        w["gateWaiting"]=pose.waiting;
        if (present(w,"crateId")) {
            auto &crate=cargo(game,w);
            crate["x"]=pose.x; crate["z"]=pose.z;
        }
        if (pose.arrived) {
            w.erase("toWorkCenter");
            if (present(w,"crateId")) {
                const auto &target=w.at("deliveryApproach");
                if (!destination(game,w) || target.at("crateId")!=w.at("crateId") ||
                    target.at("centerId")!=w.at("centerId") ||
                    pose.x!=float(target.at("x").get<double>()) || pose.z!=float(target.at("z").get<double>()) ||
                    nav_intent_finish(double(key(w.at("id"))))!=1)
                    throw std::logic_error("Unconfirmed delivery");
                deliver(game,w,cargo(game,w));
            } else if (w.at("status")=="returning") {
                const auto &door=entrance(game,w);
                if (pose.x!=float(door.at("x").get<double>()) || pose.z!=float(door.at("z").get<double>()))
                    throw std::logic_error("Unconfirmed home arrival");
                enterVillage(w,arrivals,retired);
            } else if (present(w,"taskId") && onDuty(game,w)) beginWork(game,w);
            else {
                // A reserved approach must reach its certified endpoint even
                // if the shift expired en route. Reopen the job at that point.
                if (present(w,"taskId")) {
                    currentJob(game,w).task->at("workerId")=nullptr;
                    w["taskId"]=nullptr;
                }
                if (nav_intent_finish(double(key(w.at("id"))))!=1) throw std::logic_error("Lost arrival");
                if (leisure::strolling(w)) leisure::settle(w);
                w["status"]="idle";
                w["running"]=false;
            }
            changed();
            trips.erase(found);
        }
    }
    if (!retired.apply()) throw std::runtime_error("Home cleanup failed");
    nav_intent_clear_changes();
}
} // namespace wild::campaign::workforce
