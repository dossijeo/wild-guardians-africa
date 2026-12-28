#include "worker-contact.h"
#include "campaign-draws.h"
#include "entity-state.h"
#include "../../../src/world/wild-engine/spatial-animal-session.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include <set>

namespace wild::campaign::workforce {
namespace {
constexpr double chance=WILD_FRONTAL_PROBABILITY,low=WILD_MIN_PUSH,high=WILD_MAX_PUSH;
static_assert(chance>=0 && chance<=1 && low>0 && low<=high && high<=8);

simtime::Tick durationOf(const Json &w,const Json &phase) {
    const auto &clips=model::library(w.at("profile").get_ref<const std::string &>()).clips;
    if (phase=="fall") return simtime::ticks(clips[model::fall].duration);
    if (phase=="rise") return simtime::ticks(clips[model::getUp].duration);
    if (phase=="exit") return simtime::ticks(model::exitSeconds);
    throw std::invalid_argument("Invalid injury phase");
}
void transition(Json &w,const char *phase) {
    w["injury"]={{"phase",phase},{"remainingMicros",durationOf(w,phase)}};
}
bool civilian(const Json &w) {
    return w.at("status")=="returning" && !present(w,"incapacitated");
}
// The last worker may have been incapacitated by a different animal, or
// the last attacker may have retired after spending its remaining credit.
bool together(const Json &game,const Json &pair) {
    auto member=[](const Json &rows,const Json &id)->const Json* {
        for (const auto &row:rows) if (row.at("id")==id) return &row;
        return nullptr;
    };
    const auto *a=member(game.at("raid").at("animals"),pair[0]);
    const auto *w=member(game.at("workers"),pair[1]);
    return a && w && civilian(*w) && a->at("hitsRemaining")>0 &&
        a->at("status")!="gone" && a->at("status")!="retreating" &&
        (pair[2]==false || w->value("hits",0)>0) &&
        std::hypot(w->at("x").get<double>()-a->at("x").get<double>(),
                   w->at("z").get<double>()-a->at("z").get<double>())<a->at("radius").get<double>()+1.1;
}
}
bool grounded(const Json &w) {
    return present(w,"injury") && w.at("injury").at("phase")!="exit";
}
bool recover(Json &w,simtime::Tick elapsed) {
    bool stood=false;
    while (elapsed>0 && present(w,"injury")) {
        auto &action=w.at("injury");
        simulation::Remaining left(action.at("remainingMicros").get<simtime::Tick>());
        const auto step=left.limit(elapsed);
        elapsed-=step;
        if (!left.advance(step)) {
            action["remainingMicros"]=left.micros;
            break;
        }
        if (action.at("phase")=="fall") transition(w,"rise");
        else if (action.at("phase")=="rise") {
            transition(w,"exit");
            stood=true;
        } else w.erase("injury");
    }
    return stood;
}

void Encounters::validate(const Json &game) {
    const auto invalid=[] { throw std::invalid_argument("Invalid worker contact"); };
    for (const auto &w:game.at("workers")) {
        const auto hits=w.value("hits",0);
        if ((w.contains("hits") && !w.at("hits").is_number_integer()) ||
            hits<0 || hits>2 || (hits==2)!=present(w,"incapacitated")) invalid();
        if (!present(w,"injury")) continue;
        const auto &phase=w.at("injury").at("phase"),&left=w.at("injury").at("remainingMicros");
        if (!hits || !left.is_number_integer() || left<=0 || left>durationOf(w,phase) ||
            (grounded(w) && (w.at("status")!="returning" || present(w,"taskId") || present(w,"crateId")))) invalid();
    }
    if (!present(game,"raid")) return;
    const auto &raid=game.at("raid"),&pairs=raid.at("encounters");
    if (!pairs.is_array()) invalid();
    std::set<std::pair<std::string,std::string>> seen;
    for (const auto &pair:pairs) {
        if (!pair.is_array() || pair.size()!=3 || !pair[0].is_string() || !pair[1].is_string() ||
            !pair[2].is_boolean() || !together(game,pair) ||
            !seen.emplace(pair[0].get<std::string>(),pair[1].get<std::string>()).second) invalid();
    }
}

Encounters::Encounters(Json &game) {
    for (auto &w:game.at("workers")) if (civilian(w))
        people.push_back({&w,w.at("x"),w.at("z")});
}

bool Encounters::meet(Json &game,WorkRoutes &routes,Arrivals &arrivals,Json &animal,double x,double z,double yaw) {
    if (people.empty()) return false;
    auto &pairs=game.at("raid").at("encounters");
    const auto &id=animal.at("id");
    const double r=animal.at("radius"),reach=r+1.1;
    const double ax=animal.at("x"),az=animal.at("z");
    for (const auto &origin:people) {
        auto &w=*origin.worker;
        if (!civilian(w)) continue;
        const double wx=w.at("x"),wz=w.at("z"),dx=wx-x,dz=wz-z;
        const double u=origin.x-ax,v=origin.z-az;
        if (std::min(dx,u)>reach || std::max(dx,u)<-reach || std::min(dz,v)>reach || std::max(dz,v)<-reach) continue;
        const bool close=std::hypot(dx,dz)<reach;
        // The reservation fence keeps discs disjoint. Use the same small
        // physical contact margin as attack sites, never require penetration.
        const bool collision=spatial::clearance({{u,v},{dx,dz}},{0,0})<=r+model::workerRadius+spatial::attackSiteMargin;
        if (!close && !collision) continue;
        const auto &worker=w.at("id");
        auto last=std::find_if(pairs.begin(),pairs.end(),[&](const Json &row){return row[0]==id && row[1]==worker;});
        const bool seen=last!=pairs.end(),prior=seen && (*last)[2]==true;
        if (!seen && !collision && dx*std::sin(yaw)+dz*std::cos(yaw)<=0) continue;
        if (!spatial::lineOfEffect({x,z},{wx,wz},0)) continue;
        bool hit=prior;
        if (!seen || (collision && !prior)) {
            Draws draws{game.at("rng").get<std::uint32_t>()};
            hit=collision || draws.next()<chance;
            if (hit) {
                const int hits=w.value("hits",0)+1;
                const bool disabled=hits>=2;
                double moved=0;
                if ((collision || disabled) && !grounded(w)) {
                    routes.interrupt(w);
                    routes.changed();
                    if (collision) {
                        const auto body=arrivals.body(worker.get_ref<const std::string &>());
                        double px=wx,pz=wz;
                        moved=spatial::displaceWorker(body,dx||dz?std::atan2(dx,dz):yaw,low+draws.next()*(high-low),px,pz);
                        w["x"]=px;
                        w["z"]=pz;
                    }
                    w["running"]=false;
                    w["gateWaiting"]=false;
                    transition(w,"fall");
                }
                animal["hitsRemaining"]=animal.at("hitsRemaining").get<int>()-1;
                w["hits"]=hits;
                if (disabled) {
                    w["incapacitated"]=true;
                    for (auto &person:game.at("people")) if (person.at("id")==w.at("personId"))
                        person["recoveryUntil"]=game.at("day").get<int>()+1;
                }
                publishEvent(game,{{"type",disabled?"WorkerIncapacitated":"WorkerHit"},{"targetId",worker},
                    {"animalId",id},{"collision",collision},{"pushed",moved},
                    {"presentation",{{"elapsed",game.at("elapsed")},{"x",wx},{"z",wz}}}});
            }
            game["rng"]=draws.state;
        }
        if (animal.at("hitsRemaining")==0) return true;
        if (seen) (*last)[2]=hit;
        else pairs.push_back(Json::array({id,worker,hit}));
    }
    return false;
}

void Encounters::finish(Json &game) {
    auto &pairs=game.at("raid").at("encounters");
    if (!pairs.empty()) pairs.erase(std::remove_if(pairs.begin(),pairs.end(),
        [&](const auto &pair){return !together(game,pair);}),pairs.end());
}
} // namespace wild::campaign::workforce
