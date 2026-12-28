#include "work-routes.h"
#include "cultivation.h"
#include "placement.h"

extern "C" {
void nav_intent_reset();
int nav_intent_set_time(double);
int nav_intent_execution_begin();
int nav_intent_action_active(double);
int nav_intent_finish(double);
void nav_intent_clear_changes();
}

namespace wild::campaign::workforce {
namespace {
using Key=std::uint64_t;
const std::string &name(const Json &item) { return item.get_ref<const std::string &>(); }
Key key(const Json &id) {
    const auto &text=name(id);
    const auto dash=text.rfind('-');
    if (dash==std::string::npos) throw std::invalid_argument("Missing campaign identifier");
    Key n=0;
    const auto end=text.data()+text.size();
    const auto result=std::from_chars(text.data()+dash+1,end,n);
    if (!n || n>=(1ull<<53) || result.ec!=std::errc{} || result.ptr!=end)
        throw std::invalid_argument("Invalid campaign identifier");
    return n;
}
double rank(Key n) {
    double scale=10;
    while (scale<=double(n)) scale*=10;
    return double(n)/scale;
}
bool available(const Json &game,const Json &w) {
    if (!present(w,"centerId") || present(w,"taskId") || present(w,"incapacitated") ||
        w.at("contractDay")!=game.at("day") ||
        (w.at("status")!="idle" && (w.at("status")!="arriving" || present(w,"raidReturn")))) return false;
    for (size_t i=0;i<names.size();++i)
        if (w.at("profile")==names[i]) return game.at("time")<ends[i];
    throw std::invalid_argument("Unknown shift");
}

struct WaterJob {
    Json::iterator task;
    Json &plant;
};
WaterJob watering(Json &game,const Json &w) {
    auto &tasks=game.at("tasks");
    auto t=std::find_if(tasks.begin(),tasks.end(),[&](const auto &job){return job.at("id")==w.at("taskId");});
    if (t==tasks.end() || t->at("workerId")!=w.at("id") || (t->at("kind")!="initial" && t->at("kind")!="water"))
        throw std::logic_error("Lost watering job");
    for (auto &p:game.at("plants"))
        if (p.at("id")==t->at("targetId") && p.at("alive")==true && !present(p,"blessing")) return {t,p};
    throw std::logic_error("Lost watering target");
}

void beginWatering(Json &game,Json &w) {
    // The intent owns the destination and checks arrival against the
    // reserved body and current terrain before releasing its corridor.
    if (nav_intent_action_active(double(key(w.at("id"))))!=1) throw std::logic_error("Incomplete service route");
    const auto [task,plant]=watering(game,w);
    const auto &clips=model::library(name(w.at("profile")));
    w["heading"]=std::atan2(plant.at("x").get<double>()-w.at("x").get<double>(),
                            plant.at("z").get<double>()-w.at("z").get<double>());
    w["running"]=false;
    w["status"]="acting";
    w["actionRemaining"]=(task->at("kind")=="initial"?model::initialSeconds:model::wateringSeconds)/clips.speed;
}

bool water(Json &game,Json &w,double seconds) {
    const auto left=std::max(0.,w.at("actionRemaining").get<double>()-seconds);
    w["actionRemaining"]=left;
    if (left>1e-9) return false;
    auto [task,plant]=watering(game,w);
    if (nav_intent_finish(double(key(w.at("id"))))!=1) throw std::logic_error("Lost watering intent");
    for (auto &slot:plant.at("water")) if (slot.at("status")=="due") {
        slot["status"]="manual";
        slot["wait"]=0;
        plant["toleranceBonus"]=0;
        publishEvent(game,{{"type","WaterSatisfied"},{"workerId",w.at("id")},{"targetId",plant.at("id")}});
        break;
    }
    game.at("tasks").erase(task);
    w["taskId"]=nullptr;
    w["status"]="idle";
    return true;
}

} // namespace

WorkRoutes::WorkRoutes() { nav_intent_reset(); }
WorkRoutes::~WorkRoutes() { nav_intent_reset(); }

bool WorkRoutes::reserve(Json &w,std::uint64_t body) {
    const auto &id=name(w.at("id"));
    spatial::WorkerRoute route{};
    Key blocker=0;
    const auto result=spatial::reserveWorkerRoute(key(w.at("id")),body,model::workerRadius,
                                                 present(w,"recovering"),w.at("runRemaining"),route,blocker);
    if (result==spatial::Reservation::invalid) throw std::logic_error("Invalid worker reservation");
    if (result!=spatial::Reservation::ready) {
        if (blocker) {
            auto peer=trips.find("worker-"+std::to_string(blocker));
            if (peer!=trips.end()) wakeAfter[blocker]=peer->second.distance+2*model::workerRadius;
        }
        if (nav_intent_finish(double(key(w.at("id"))))!=1) throw std::logic_error("Lost worker proposal");
        return false;
    }
    const Trip trip{route,w.at("runPhase"),w.at("walkPhase"),w.at("carryPhase")};
    if (!trips.emplace(id,trip).second) throw std::logic_error("Duplicate worker trip");
    w.erase("nativeRouteAdmission");
    return true;
}

void WorkRoutes::approach(const Json &game,Json &w,std::uint64_t body) {
    const auto actor=key(w.at("id"));
    const auto &centers=game.at("structures");
    const auto center=std::find_if(centers.begin(),centers.end(),[&](const auto &s){
        return s.at("id")==w.at("centerId") && s.at("status")=="intact";
    });
    if (center==centers.end()) return;
    // An idle worker may also gather by a living crop. Keep its central
    // service point open and let the spatial owner veto every destination.
    const auto tryPoint=[&](terrain::Point at,double dx,double dz) {
        return spatial::proposeFarmWalk(actor,at[0]+dx,at[1]+dz,at[0],at[1],model::workerRadius)
            && reserve(w,body);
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

void WorkRoutes::assign(Json &game,const Arrivals &arrivals) {
    dirty=false;
    wakeAfter.clear();
    spatial::WorkerPlan plan;
    std::unordered_map<Key,Json*> people,jobs;
    for (auto &t:game.at("tasks")) {
        if (present(t,"workerId")) continue;
        if (t.at("kind")!="initial" && t.at("kind")!="water") continue;
        const auto id=key(t.at("id"));
        jobs.emplace(id,&t);
        plan.irrigation(id,key(t.at("centerId")),key(t.at("targetId")),t.at("created"),rank(id));
    }
    for (auto &w:game.at("workers")) {
        if (!arrivals.body(name(w.at("id"))) || trips.count(name(w.at("id"))) || !available(game,w)) continue;
        const auto id=key(w.at("id"));
        people.emplace(id,&w);
        plan.worker(id,key(w.at("centerId")),w.at("x"),w.at("z"),rank(id));
    }
    if (people.empty()) return;
    for (const auto &p:game.at("plants")) {
        plan.crop(key(p.at("id")),p.at("x"),p.at("z"),p.at("alive"),p.at("species")=="platano");
    }
    std::vector<spatial::WorkerPlan::Assignment> selected;
    if (!plan.commit(selected)) throw std::runtime_error("Invalid worker plan");

    for (auto [task,actor]:selected) {
        auto &w=*people.at(actor);
        auto &t=*jobs.at(task);
        const auto &id=name(w.at("id"));
        if (!reserve(w,arrivals.body(id))) continue;
        w["status"]="walking";
        w["taskId"]=t.at("id");
        t["workerId"]=id;
        t["blocked"]=false;
    }
    // Give productive work first choice. Only unassigned arrivals should
    // reserve space by the work center, in the same order as their contracts.
    for (auto &w:game.at("workers")) {
        const auto &id=name(w.at("id"));
        if (w.at("status")=="arriving" && people.count(key(w.at("id"))) && !trips.count(id))
            approach(game,w,arrivals.body(id));
    }
    if (!trips.empty() && nav_intent_execution_begin()!=1) throw std::runtime_error("Cannot begin farm motion");
    nav_intent_clear_changes();
}

void WorkRoutes::advance(Json &game,Arrivals &arrivals,std::uint64_t &nextBody,double seconds) {
    auto &time=game.at("time");
    if (!std::isfinite(seconds) || seconds<0) throw std::invalid_argument("Invalid worker interval");
    if (seconds==0 || game.at("initialPreparation")==true) return;
    if (time.get<double>()+seconds>250) throw std::invalid_argument("End of shift not supported yet");
    if (nav_intent_set_time(game.at("elapsed"))!=1) throw std::runtime_error("Worker clock mismatch");
    while (seconds>0.) {
        const auto dt=std::min(.1,seconds);
        step(game,arrivals,nextBody,dt);
        seconds-=dt;
        if (seconds<1e-12) break;
    }
}

void WorkRoutes::step(Json &game,Arrivals &arrivals,std::uint64_t &nextBody,double seconds) {
    auto &workers=game.at("workers");
    auto &time=game.at("time"), &elapsed=game.at("elapsed");
    if (dirty) assign(game,arrivals);
    const auto at=elapsed.get<double>()+seconds;
    if (!spatial::advanceWorkers(at)) throw std::runtime_error("Invalid worker step at "+std::to_string(at));
    elapsed=at;
    time=time.get<double>()+seconds;
    if (grow(game,seconds)) changed();
    for (auto &w:workers) {
        if (w.at("status")=="acting") {
            if (water(game,w,seconds)) changed();
            continue;
        }
        const auto &id=name(w.at("id"));
        auto found=trips.find(id);
        if (found==trips.end()) continue;
        auto &trip=found->second;
        spatial::WorkerPose pose;
        if (!spatial::workerPose(trip.route,pose)) throw std::runtime_error("Lost worker route");
        trip.distance=pose.distance;
        if (!wakeAfter.empty()) {
            const auto retry=wakeAfter.find(key(w.at("id")));
            if (retry!=wakeAfter.end() && pose.distance>=retry->second) changed();
        }
        w["x"]=pose.x; w["z"]=pose.z; w["heading"]=pose.yaw;
        w["runPhase"]=trip.run+pose.run;
        w["walkPhase"]=trip.walk+pose.walk;
        w["carryPhase"]=trip.carry+pose.carry;
        w["runRemaining"]=pose.remaining;
        w["running"]=pose.running;
        if (pose.arrived) {
            if (present(w,"taskId")) beginWatering(game,w);
            else {
                if (nav_intent_finish(double(key(w.at("id"))))!=1) throw std::logic_error("Lost arrival");
                w["status"]="idle";
                w["running"]=false;
            }
            changed();
            trips.erase(found);
        }
    }
    nav_intent_clear_changes();
    const auto before=nextBody;
    arrivals.admit(workers,nextBody);
    if (before!=nextBody) changed();
}
} // namespace wild::campaign::workforce
