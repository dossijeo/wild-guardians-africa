#include "raid-entry.h"
#include "entity-state.h"
#include "crop-impact.h"
#include "worker-contact.h"
#include "work-routes.h"
#include "view.h"
#include "farm-power.h"
#include "shield.h"
#include "guardian-origin.h"
#include "../motion/knockdown-time.h"
#include "structure-goal.h"
#include "wall-defense.h"
#include "../../../src/world/wild-engine/spatial-worker-session.h"
#include "dawn.h"
#include "placement.h"
#include "../world-terrain-state.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include "../../../src/world/wild-engine/spatial-dynamic-bodies.h"

extern "C" {
float spatial_surface_anywhere(float,float);
int spatial_build_nav_profile(int,float,int);
int spatial_select_nav_profile_index(int);
int spatial_animal_attack_segment_clear(double,double,double,double,double);
int spatial_body_remove(double);
}

namespace wild::campaign::raids {
namespace {
using spatial::Point;
struct Site {
    const recipe::Animal &species;
    Point entry,exit,service,centerService;
    double heading;
    spatial::SolidGoal wall;
};
const recipe::Animal &definition(const Json &id) {
    for (const auto &a:recipe::animals) if (a.id==id) return a;
    throw std::invalid_argument("Unknown raid species");
}

struct Formation {
    std::vector<std::uint64_t> bodies;
    std::vector<Site> sites;
    std::vector<Point> civilians;
    std::vector<walls::Defense> defenses;
    const Json *barrier=nullptr;
    // The clearance kernel is identical to the polygon form. Reuse its
    // two vertices for the lifetime of the trial instead of allocating
    // a temporary vector for every rejected bearing.
    spatial::Polygon segment{Point{},Point{}};
    double clearance(Point a,Point b,Point p) {
        segment[0]=a;
        segment[1]=b;
        return spatial::clearance(segment,p);
    }
    ~Formation() {
        for (auto id:bodies) spatial_body_remove(double(id));
    }
    bool place(const recipe::Animal &a,Point focus,const spatial::Polygon &hull,
               double direction,double distance,std::uint64_t id,double offset,signed char &exitClear) {
        const double x=std::sin(direction),z=std::cos(direction);
        const Point start{focus[0]+x*distance,focus[1]+z*distance};
        const Point exit{start[0]+x*3,start[1]+z*3};
        // All bends at this bearing keep the same entry and escape segment.
        if (!exitClear) {
            if (barrier && shield::distance(*barrier,start[0],start[1])<
                barrier->at("radius").get<double>()+a.body) { exitClear=-1; return false; }
            for (const auto &other:sites)
                if (std::hypot(start[0]-other.entry[0],start[1]-other.entry[1])<=a.body+other.species.body+1 ||
                    clearance(other.service,other.entry,start)<=a.body+other.species.body+spatial::attackSiteMargin) { exitClear=-1; return false; }
            for (const auto &p:civilians)
                if (clearance(start,exit,p)<=a.body+1.1) { exitClear=-1; return false; }
        }

        // A visible patch of land can be on the wrong side of a river.
        // Require a swept path to the perimeter AND the authored escape
        // distance, using the exact same footprint as the execution profile.
        Point service;
        const Point approach{focus[0]+std::sin(direction+offset)*distance,focus[1]+std::cos(direction+offset)*distance};
        if (!spatial::servicePoint(hull,approach,a.body+.5,service)) return false;
        const Point centerService=service;
        const auto wall=walls::intercept(defenses,start,service,a.body);
        if (wall.id && spatial::distance(start,service)<.01) return false;
        auto swept=[&](Point end) {
            return spatial_animal_attack_segment_clear(start[0],start[1],end[0],end[1],a.body)==1;
        };
        // Until the first flight reservation each civilian owns the disc
        // at the alarm position. Pick a clear bearing now, never a later time.
        for (const auto &p:civilians)
            if (clearance(service,start,p)<=a.body+1.1) return false;
        for (const auto &other:sites) {
            // A wall segment has one attack lease even when two bodies fit along it.
            if (wall.id && wall.id==other.wall.id) return false;
            const double gap=a.body+other.species.body+spatial::attackSiteMargin;
            if (spatial::distance(other.service,service)<=gap ||
                clearance(other.service,other.entry,service)<=gap ||
                clearance(service,start,other.service)<=gap ||
                clearance(service,start,other.entry)<=gap) return false;
        }
        // The bend changes only the service point. Reuse the exit sweep
        // while this body, start, radius and all reservations are unchanged.
        if (!exitClear) exitClear=swept(exit)?1:-1;
        if (exitClear<0 || !swept(service) || !spatialAdmitAnimal(id,start[0],start[1],a.body)) return false;
        bodies.push_back(id);
        sites.push_back({a,start,exit,service,centerService,std::atan2(service[0]-start[0],service[1]-start[1]),wall});
        return true;
    }
    bool select(const Json &group,const Json &center,const spatial::Polygon &hull,
                int side,std::uint64_t nextBody,double base,size_t &failedAt) {
        // With no camera hint, prefer the seeded approach and expand to
        // neighboring directions in pairs. Failed probes never draw again.
        const Point focus{center.at("x"),center.at("z")};
        constexpr double pi=3.14159265358979323846;
        bodies.reserve(group.size());
        sites.reserve(group.size());
        // Large bodies need a wider part of the approach. Reserve them first
        // on narrow terrain, then publish in the original campaign order.
        std::vector<size_t> order(group.size());
        std::iota(order.begin(),order.end(),0);
        std::stable_sort(order.begin(),order.end(),[&](size_t a,size_t b){
            return definition(group[a]).body>definition(group[b]).body;
        });
        size_t required=0;
        for (const auto index:order) {
            required=std::max(required,index+1);
            const auto &a=definition(group[index]);
            if (spatial_build_nav_profile(a.context,float(a.body),0)<=0) return false;
            std::array<signed char,4*64> exits{};
            bool placed=false;
            for (int k=0;k<=16 && !placed;++k) {
              size_t probe=0;
              const auto bend=(k%2?(k+1)/2:-k/2)*pi/32;
              for (double d:{10.+a.body,14.+a.body,18.+a.body,8.+a.body}) {
                for (int i=0;i<64;++i) {
                    auto &clear=exits[probe++];
                    if (clear<0) continue;
                    const int offset=(i%2?(i+1)/2:-i/2);
                    const double seed[]={-pi*.5,pi*.5,pi,0.};
                    const double angle=seed[side]+base+pi*offset/32;
                    if (place(a,focus,hull,angle,d,nextBody+index,bend,clear)) { placed=true; break; }
                }
                if (placed) break;
              }
            }
            // A shorter roster still fails if all bodies tried up to and
            // including this one are present in the same stable size order.
            if (!placed) {
                failedAt=required;
                return false;
            }
        }
        std::vector<Site> ordered;
        ordered.reserve(sites.size());
        for (size_t i=0;i<order.size();++i)
            ordered.push_back(sites[std::find(order.begin(),order.end(),i)-order.begin()]);
        sites.swap(ordered);
        std::iota(bodies.begin(),bodies.end(),nextBody);
        return true;
    }
};
Json position(Point p) { return {{"x",p[0]},{"z",p[1]}}; }
} // namespace

Wave::~Wave() {
    for (auto id:bodies) if (id) spatial_body_remove(double(id));
}

bool Wave::enter(Json &game,bool daytime,std::uint64_t &nextBody) {
    if (!bodies.empty()) return false;
    const auto &prior=game.at("raid");
    const bool continuing=!prior.is_null();
    Json follow;
    if (continuing) {
        const auto index=prior.at("waveIndex").get<size_t>()+1;
        if (index>=prior.at("waves").size() || prior.at("daytime")!=daytime) return false;
        const auto &actors=prior.at("waves").at(index);
        follow={{"done",false},{"at",game.at("time")},{"group",Json::array()},{"actors",actors}};
        for (const auto &a:actors) follow.at("group").push_back(a.at("species"));
    }
    auto &plan=continuing?follow:game.at(daytime?"dayPlan":"nightPlan");
    if (plan.is_null() || plan.at("done")==true || simtime::ticks(plan.at("at"))>simtime::ticks(game.at("time"))) return false;
    const auto &group=plan.at("group");
    if (!group.is_array() || group.empty() || group.size()>recipe::activeWaveLimit) return false;
    if (plan.contains("actors")) for (const auto &actor:plan.at("actors")) checkStrikeProfile(actor);
    const Json *center=nullptr;
    Draws random{game.at("rng").get<std::uint32_t>()};
    Formation formation;
    const auto side=random.index(4);
    // Try the complete authored formation on every center first. When a
    // pressure wave cannot fit, put its untouched suffix in the next wave.
    // Retry an ordered prefix, never the transient body-size sort order.
    // Per center and bearing, only within this alarm. No contact, ownership
    // or terrain state changes between unsuccessful trials.
    std::vector<std::array<size_t,8>> rejected;
    auto admit=[&](const Json &roster) {
        size_t centerIndex=0;
        for (const auto &candidate:game.at("structures")) {
            if (candidate.at("kind")!="center" || candidate.at("status")!="intact") continue;
            if (centerIndex==rejected.size()) rejected.emplace_back();
            auto &limits=rejected[centerIndex++];
            const auto hull=terrain::centerFootprint(candidate,game.at("villages").front(),game);
            for (int attempt=0;attempt<8;++attempt) {
                auto &limit=limits[attempt];
                if (limit && roster.size()>=limit) continue;
                Formation trial;
                trial.barrier=shield::active(game);
                for (const auto &s:game.at("structures")) if (walls::standing(s))
                    trial.defenses.push_back({walls::physicalSpan(s),&s});
                for (const auto &w:game.at("workers")) if (w.at("status")=="returning")
                    trial.civilians.push_back({w.at("x"),w.at("z")});
                if (!trial.select(roster,candidate,hull,side,nextBody,attempt*.7853981633974483,limit)) {
                    // A 45-degree offset reorders the same 64 bearings. It can
                    // change which combination fits, but not a fully blocked ring.
                    if (trial.sites.empty()) {
                        if (limit) std::fill(limits.begin()+attempt+1,limits.end(),limit);
                        break;
                    }
                    continue;
                }
                center=&candidate;
                formation.sites.swap(trial.sites);
                formation.bodies.swap(trial.bodies);
                break;
            }
            if (center) break;
        }
        return center!=nullptr;
    };
    if (!admit(group) && (continuing || plan.value("pressureVersion",0)==1)) {
        auto prefix=group;
        while (prefix.size()>1) {
            prefix.erase(prefix.end()-1);
            if (admit(prefix)) break;
        }
    }
    if (spatial_select_nav_profile_index(1)<=0) throw std::runtime_error("Worker profile unavailable after raid selection");
    if (formation.sites.empty()) return false;

    const auto day=game.at("day").get<int>();
    const auto raidId="raid-"+std::to_string(day)+(daytime?"-day":"-night");
    Json raid={{"id",raidId},{"encounters",Json::array()},{"reservations",Json::object()},{"daytime",daytime},
               {"animals",Json::array()}};
    if (continuing) {
        raid=prior;
        raid["waveIndex"]=prior.at("waveIndex").get<size_t>()+1;
    } else if (plan.value("pressureVersion",0)==1) {
        raid["waves"]=plan.at("waves");
        raid["waveIndex"]=0;
        raid["pressureFacts"]=plan.at("pressureFacts");
    }
    if (formation.sites.size()<group.size()) {
        auto &waves=raid.at("waves");
        const auto index=raid.at("waveIndex").get<size_t>();
        auto &current=waves.at(index);
        if (!current.is_array() || current.size()!=group.size() || current!=plan.at("actors"))
            throw std::invalid_argument("Inconsistent pressure wave");
        auto cut=current.begin()+formation.sites.size();
        Json tail(cut,current.end());
        current.erase(cut,current.end());
        waves.insert(waves.begin()+index+1,tail);
    }
    int living=0,wounded=0;
    for (const auto &crop:game.at("plants")) if (crop.at("alive")==true) {
        ++living;
        if (crop.value("attackHits",0.)>0) ++wounded;
    }
    if (!daytime && plan.value("introductory",false)) {
        raid["introPlantCount"]=living;
        raid["introCropLimit"]=std::max(0,std::min(living-1,(living+4)/5));
        raid["introCropsDestroyed"]=0;
    }
    Json records=Json::array();
    std::vector<spatial::AnimalStart> incoming;
    auto next=game.at("nextId").get<std::uint64_t>();
    for (size_t i=0;i<formation.sites.size();++i) {
        const auto &site=formation.sites[i];
        const auto &a=site.species;
        const auto *preset=plan.contains("actors")?&plan.at("actors").at(i):nullptr;
        if (preset && preset->at("species")!=a.id) throw std::invalid_argument("Inconsistent formation");
        const int hits=preset?preset->at("hits").get<int>():a.low+random.index(a.high-a.low+1);
        Json animal={{"id","animal-"+std::to_string(next++)},{"species",a.id},{"hitsRemaining",hits},
                     {"spawn",position(site.entry)},{"exit",position(site.exit)}};
        if (preset && preset->contains("damageProfile")) animal["damageProfile"]=preset->at("damageProfile");
        records.push_back(animal);
        incoming.push_back({next-1,formation.bodies[i],a.context,site.service[0],site.service[1],site.heading,0.,
                            site.exit[0],site.exit[1],site.wall,site.centerService[0],site.centerService[1]});
        animal.update(Json{{"status","entering"},{"x",site.entry[0]},{"z",site.entry[1]},{"heading",site.heading},
            {"motionPhase",0},{"radius",a.body},{"targetId",nullptr},{"reservation",nullptr},{"path",nullptr},
            {"attackRemaining",0},{"attackId",nullptr},{"hitApplied",false}});
        raid.at("animals").push_back(std::move(animal));
    }
    Json facts={{"id",raidId},{"day",day},{"daytime",daytime},{"elapsed",game.at("elapsed")},{"waveIndex",raid.value("waveIndex",0)},
                {"pressureFacts",raid.value("pressureFacts",Json(nullptr))},{"exposedLiving",living},
                {"exposedWounded",wounded},{"actors",std::move(records)}};
    // The alarm has already interrupted civilian work. Discard outstanding
    // service orders in both registries before the first physical wave.
    if (!continuing) {
        auto &tasks=game.at("tasks");
        spatial::WorkerPlan retired;
        for (const auto &t:tasks) if (t.at("kind")=="repair") {
            if (workforce::present(t,"workerId")) throw std::logic_error("Occupied repair during raid");
            retired.removeTask(numericId(t.at("id").get_ref<const std::string &>()));
        }
        if (!retired.apply()) throw std::runtime_error("Repair retirement failed");
        tasks.erase(std::remove_if(tasks.begin(),tasks.end(),[](const auto &t){return t.at("kind")=="repair";}),tasks.end());
    }
    first=raid.at("animals").size()-incoming.size();
    game.at("raid")=std::move(raid);
    game.at("rng")=random.state;
    game.at("nextId")=next;
    plan["done"]=true;
    dawn::exposure(game,facts);
    event=game.at("sequence");
    focus=numericId(center->at("id").get_ref<const std::string &>());
    starts.swap(incoming);
    workforce::publishEvent(game,{{"type",continuing?"RaidWaveSpawned":"RaidSpawned"},{"raidFacts",std::move(facts)}});
    bodies.swap(formation.bodies);
    nextBody+=bodies.size();
    return true;
}

namespace {
std::uint64_t number(const Json &id) { return numericId(id.get_ref<const std::string &>()); }

Json &waveCenter(Json &game,std::uint64_t focus) {
    for (auto &row:game.at("structures"))
        if (row.at("kind")=="center" && number(row.at("id"))==focus) return row;
    throw std::invalid_argument("Lost wave center");
}

void beginHit(Json &game,Json &animal,std::uint64_t actor) {
    Draws random{game.at("rng").get<std::uint32_t>()};
    const double roll=random.next();
    const int clip=roll<.45?0:roll<.75?1:roll<.9?2:3;
    // Bind the spatial strike to the same absolute microsecond as the
    // calendar. The spatial owner requires an exact completion timestamp.
    const double now=game.at("elapsed");
    const auto finish=simtime::plus(simtime::ticks(now),simtime::ticks(definition(animal.at("species")).durations[clip]));
    const double duration=simtime::seconds(finish)-now;
    const auto id=game.at("sequence").get<std::uint64_t>();
    if (spatial::beginAnimalStrike(actor,id,clip,duration)!=simtime::seconds(finish))
        throw std::logic_error("Spatial strike clock mismatch");
    game.at("rng")=random.state;
    game.at("sequence")=id+1;
    animal.update(Json{{"status","attacking"},{"hitApplied",false},{"animation",recipe::strikes[clip]},
                       {"attackId","attack-"+std::to_string(id)},{"attackDuration",duration},{"attackRemaining",duration},
                       {"heading",spatial::animalPose(actor).yaw}});
}

void retire(Json &game,Json &a,const char *reason) {
    a["targetId"]=nullptr;
    a["status"]="retreating";
    workforce::publishEvent(game,{{"type","AnimalRetreating"},{"targetId",a.at("id")},{"species",a.at("species")},
                                  {"hitsRemaining",a.at("hitsRemaining")},{"reason",reason}});
}

// A shield shortens a committed approach. Its temporary route prefix
// belongs to this decision only. The saved service point remains intact.
void resumeApproach(Json &game,spatial::AnimalStart &site,Json &animal,std::uint64_t focus,
                    const Json *spell,double yaw,bool redirect=false) {
    animal.erase("approachShieldId");
    const auto disc=spell?Point{spell->at("x"),spell->at("z")}:Point{};
    const double contact=spell?spell->at("radius").get<double>()+animal.at("radius").get<double>()+
                               spatial::attackSiteMargin:0.;
    const auto result=spatial::approachAnimal(site,yaw,focus,disc,contact,redirect);
    if (result==spatial::DiscApproach::Blocked) {
        // No service site is free. Do not spend a swing on a distant target.
        site.crop=0;
        spatial::resumeAnimal(site,yaw,0);
        retire(game,animal,"no-reachable-target");
        return;
    }
    if (result==spatial::DiscApproach::Contact) animal["approachShieldId"]=spell->at("id");
    else if (spell && redirect) return;
    if (redirect) {
        animal["hitApplied"]=false;
        animal["attackId"]=nullptr;
        animal["status"]="walking";
    }
}

void redirect(Json &game,spatial::AnimalStart &site,Json &animal,std::uint64_t focus,const Json *spell) {
    const bool border=animal.contains("approachShieldId");
    if (border==bool(spell) || animal.at("status")=="attacking" || animal.at("status")=="retreating" ||
        animal.contains("magicStunUntil") || animal.contains("waitingForBreach") || animal.at("hitsRemaining")==0) return;
    resumeApproach(game,site,animal,focus,spell,animal.at("heading"),true);
}

void damageStructure(Json &game,const Json &animal,Json &target) {
    const bool wall=target.at("kind")=="wall";
    const auto damage=animal.contains("damageProfile")?animal.at("damageProfile").at("structureDamage").get<double>():
                                                       definition(animal.at("species")).structure;
    auto state=lifetime::read(target);
    const auto spec=lifetime::profile(target);
    const double hp=state.health,threshold=state.maximum*spec.fraction;
    state.damage(damage*(wall?1.-walls::reduction(game,target):1.),threshold+1e-9,spec.duration);
    lifetime::write(target,state);
    spatial::updateStructureHealth(number(target.at("id")),target.at("hp"),target.at("maxHp"),target.at("status")=="collapsing",
        wall?int(&walls::materialOf(target.at("material"))-workforce::model::wallMaterials)+1:0);
    auto &hits=game.at("raid")["attackedStructureIds"];
    if (hits.is_null()) hits=Json::array();
    const bool first=std::find(hits.begin(),hits.end(),target.at("id"))==hits.end();
    if (first) hits.push_back(target.at("id"));
    workforce::publishEvent(game,{{"type","StructureHit"},{"animalId",animal.at("id")},{"targetId",target.at("id")},
        {"presentation",{{"elapsed",game.at("elapsed")},{"x",animal.at("x")},{"z",animal.at("z")}}},
        {"structureHit",{{"kind",target.at("kind")},{"x",target.at("x")},{"z",target.at("z")},{"previousHp",hp},
             {"hp",target.at("hp")},{"maxHp",target.at("maxHp")},{"criticalThreshold",threshold*2},{"firstHitThisRaid",first}}}});
}

bool registerCrops(const Json &game) {
    spatial::WorkerPlan plan;
    bool any=false;
    for (const auto &p:game.at("plants")) {
        const auto id=number(p.at("id"));
        if (p.at("alive")==true) {
            cropLife(p);
            plan.crop(id,p.at("x"),p.at("z"),true,p.at("species")=="platano");
            any=true;
        } else plan.removeTarget(id);
    }
    if (!plan.apply()) throw std::runtime_error("Crop registration failed");
    return any && cropsExposed(game.at("raid"));
}

void hitTarget(Json &game,Json &animal,Json &target,const spatial::AnimalStart &site,workforce::WorkRoutes *routes) {
    const auto actor=site.actor;
    if (animal.at("hitApplied")==true || animal.at("hitsRemaining")<=0 || animal.at("targetId")!=target.at("id"))
        throw std::logic_error("Invalid animal hit");
    spatial::finishAnimalStrike(actor,number(animal.at("attackId")));
    if (site.crop) spatial::interruptAnimal(site,false);
    animal["hitApplied"]=true;
    animal["hitsRemaining"]=animal.at("hitsRemaining").get<int>()-1;
    animal["status"]="walking";
    const auto *spell=shield::active(game);
    const bool edge=animal.contains("approachShieldId");
    if (edge && (!spell || spell->at("id")!=animal.at("approachShieldId"))) {
        // A swing aimed at the vanished border cannot hit a distant building.
        workforce::publishEvent(game,{{"type","AnimalLogicalMiss"},{"attackId",animal.at("attackId")},
            {"targetId",target.at("id")},{"species",animal.at("species")},{"reason","shield-expired"}});
        return;
    }
    Json barrier;
    if (spell && (edge || shield::distance(*spell,target.at("x"),target.at("z"))<=spell->at("radius").get<double>())) {
        for (auto k:{"id","x","z","radius"}) barrier[k]=spell->at(k);
    } else if (site.crop) {
        if (!routes) throw std::logic_error("Missing field owner");
        if (!hitCrops(game,*routes,animal,target)) {
            workforce::publishEvent(game,{{"type","AnimalLogicalMiss"},{"attackId",animal.at("attackId")},
                {"targetId",target.at("id")},{"species",animal.at("species")},{"reason","crop-blocked"}});
            return;
        }
    } else damageStructure(game,animal,target);
    Json source;
    if (site.crop) source={{"kind","plant"},{"species",target.at("species")}};
    for (auto k:{"kind","x","z","yaw","culture","gate","material","baseScaleX"})
        if (target.contains(k)) source[k]=target.at(k);
    workforce::publishEvent(game,{{"type","AnimalLogicalHit"},{"attackId",animal.at("attackId")},
        {"targetId",target.at("id")},{"species",animal.at("species")},
        {"presentation",{{"version",1},{"elapsed",game.at("elapsed")},{"shield",std::move(barrier)},
            {"animal",{{"x",animal.at("x")},{"z",animal.at("z")},{"heading",animal.at("heading")}}},
            {"target",std::move(source)}}}});
}
} // namespace

void Wave::begin(Json &game,const Json &center,std::optional<Flight> flight) {
    if (moving) return;
    auto &animals=game.at("raid").at("animals");
    // Clip only the chosen approach. A remote shield does not remove
    // unrelated fields from the candidate set.
    spatial::beginAnimalRoutes(event,centerGoal(center),starts,flight && registerCrops(game));
    for (size_t i=0;i<starts.size();++i) {
        const auto id=starts[i].wall.id;
        animals[first+i].at("targetId")=starts[i].crop?Json("plant-"+std::to_string(starts[i].crop)):id?Json("structure-"+std::to_string(id)):center.at("id");
    }
    moving=true;
    if (flight) flight->routes.flightStep(game,flight->arrivals,0,true);
}

// Store the committed destination and attack site, not a path or a handle
// into the current spatial generation. Gone actors have no outstanding order.
Json Wave::orders() const {
    Json items=Json::array();
    for (size_t i=0;i<starts.size();++i) {
        const auto &a=starts[i];
        if (!bodies[i]) { items.push_back(nullptr); continue; }
        Json goal={{"actor","animal-"+std::to_string(a.actor)},{"site",position({a.centerX,a.centerZ})}};
        if (a.crop) {
            goal["crop"]="plant-"+std::to_string(a.crop);
            goal["contact"]=position({a.x,a.z});
        } else if (a.wall.id) {
            goal["obstacle"]="structure-"+std::to_string(a.wall.id);
            goal["contact"]=position({a.x,a.z});
        }
        items.push_back(std::move(goal));
    }
    return {{"version",2},{"focus","structure-"+std::to_string(focus)},{"moving",moving},{"orders",std::move(items)}};
}

void Wave::restore(Json &game,std::uint64_t &nextBody,Flight flight) {
    const auto invalid=[] { throw std::invalid_argument("Invalid current wave"); };
    auto &raid=game.at("raid");
    auto &animals=raid.at("animals");
    const auto &record=game.at("wildEncounter");
    const auto &items=record.at("orders");
    if (!animals.is_array() || items.size()>recipe::activeWaveLimit || items.size()>animals.size()) invalid();
    const auto structure=[&](const Json &id)->const Json & {
        for (const auto &row:game.at("structures")) if (row.at("id")==id) return row;
        throw std::invalid_argument("Unknown target");
    };
    const auto &center=structure(record.at("focus"));
    if (center.at("kind")!="center") invalid();
    focus=number(center.at("id"));
    event=game.at("sequence");
    first=animals.size()-items.size();
    moving=record.at("moving");
    for (size_t i=0;i<first;++i) if (animals[i].at("status")!="gone") invalid();
    if (items.empty()) {
        // Between formations only the next planned group is outstanding.
        if (moving || !raid.contains("waves") || raid.at("waveIndex").get<size_t>()+1>=raid.at("waves").size()) invalid();
        return;
    }
    starts.resize(items.size());
    bodies.resize(items.size());
    std::vector<spatial::AnimalStart> live;
    std::set<std::uint64_t> ids,claimedCrops;
    const auto now=simtime::ticks(game.at("elapsed"));
    for (size_t i=0;i<items.size();++i) {
        const auto &a=animals[first+i],&order=items[i];
        if (a.at("status")=="gone") {
            if (!order.is_null() || !moving) invalid();
            continue;
        }
        checkStrikeProfile(a);
        const auto &spec=definition(a.at("species"));
        const auto id=number(a.at("id"));
        const auto &status=a.at("status");
        const auto &hits=a.at("hitsRemaining");
        if (!order.is_object() || order.at("actor")!=a.at("id") || !ids.insert(id).second ||
            id>=game.at("nextId") || a.at("radius")!=spec.body || !hits.is_number_integer() ||
            hits<0 || hits>64 || (!moving && status!="entering") ||
            (status!="entering" && status!="walking" && status!="attacking" && status!="waiting" && status!="retreating") ||
            (status=="waiting" && !a.contains("magicStunUntil") && !a.contains("waitingForBreach")) ||
            (a.contains("magicStunUntil") && simtime::ticks(a.at("magicStunUntil"))<=now)) invalid();
        const auto &site=order.at("site"),&exit=a.at("exit");
        auto &start=starts[i];
        start={id,nextBody,spec.context,site.at("x"),site.at("z"),a.at("heading"),a.at("motionPhase"),
               exit.at("x"),exit.at("z"),{},site.at("x"),site.at("z")};
        if (order.contains("crop")) {
            if (order.contains("obstacle") || !moving || !cropsExposed(raid) ||
                (!a.contains("magicStunUntil") && order.at("crop")!=a.at("targetId"))) invalid();
            start.crop=number(order.at("crop"));
            if (!claimedCrops.insert(start.crop).second) invalid();
            start.x=order.at("contact").at("x");
            start.z=order.at("contact").at("z");
            const auto &plants=game.at("plants");
            auto p=std::find_if(plants.begin(),plants.end(),[&](const auto &v){return v.at("id")==order.at("crop");});
            if (p==plants.end() || p->at("alive")!=true ||
                !(std::hypot(start.x-p->at("x").get<double>(),start.z-p->at("z").get<double>())<=spec.body+.65)) invalid();
        } else if (order.contains("obstacle")) {
            const auto &row=structure(order.at("obstacle"));
            if (row.at("kind")!="wall") invalid();
            start.wall=walls::solidGoal(row);
            start.x=order.at("contact").at("x");
            start.z=order.at("contact").at("z");
        }
        if (a.contains("waitingForBreach") && !start.wall.id) invalid();
        if (status=="attacking" && (a.at("hitApplied")!=false || hits==0 ||
            a.at("targetId")!=(start.crop?order.at("crop"):start.wall.id?order.at("obstacle"):center.at("id")))) invalid();
        if (spatial_build_nav_profile(spec.context,float(spec.body),0)<=0 ||
            !spatialAdmitAnimal(nextBody,a.at("x"),a.at("z"),spec.body)) invalid();
        bodies[i]=nextBody++;
        live.push_back(start);
    }
    if (spatial_select_nav_profile_index(1)<=0) invalid();
    if (!moving) return;
    registerCrops(game);
    spatial::restoreAnimalBodies(event,centerGoal(center),live);
    // A footprint can outlive its final attacker.
    for (const auto &s:game.at("structures")) if (s.at("status")=="collapsing" && s.at("kind")=="wall") {
        const auto id=number(s.at("id"));
        if (std::none_of(live.begin(),live.end(),[&](const auto &a){return a.wall.id==id;}))
            spatial::exposeSolid(walls::solidGoal(s));
    }
    for (size_t i=0;i<items.size();++i) {
        if (!bodies[i]) continue;
        auto &a=animals[first+i];
        if (a.contains("magicStunUntil") || a.contains("waitingForBreach")) continue;
        auto &site=starts[i];
        const bool strike=a.at("status")=="attacking";
        // A settled strike owns no route until the next simulation tick.
        if (a.at("hitApplied")==true && a.at("status")=="walking") continue;
        const bool leave=a.at("status")=="retreating";
        auto goal=site;
        if (strike) {
            goal.x=a.at("x");
            goal.z=a.at("z");
        }
        if (strike || leave) spatial::resumeAnimal(goal,a.at("heading"),leave?0:focus);
        else resumeApproach(game,site,a,focus,shield::active(game),a.at("heading"));
        if (!strike) continue;
        const auto checkPose=spatial::animalPose(site.actor);
        if (!checkPose.arrived) throw std::invalid_argument("Strike without contact: "+std::to_string(site.actor)+
            " pending="+std::to_string(checkPose.pending)+" at="+std::to_string(checkPose.until));
        const auto left=simtime::ticks(a.at("attackRemaining"));
        int clip=0;
        while (clip<4 && a.at("animation")!=recipe::strikes[clip]) ++clip;
        if (clip==4 || left<=0 || left>simtime::ticks(a.at("attackDuration")) ||
            simtime::ticks(a.at("attackDuration"))!=simtime::ticks(definition(a.at("species")).durations[clip])) invalid();
        const double finish=simtime::seconds(simtime::plus(now,left));
        if (spatial::beginAnimalStrike(site.actor,number(a.at("attackId")),clip,finish-simtime::seconds(now))!=finish)
            throw std::logic_error("Lost strike deadline");
    }
    flight.routes.flightStep(game,flight.arrivals,0);
}

bool Wave::attack(Json &game,const Json &input,const std::string &command,Flight flight) {
    const auto id=input.value("targetId",std::string{});
    if (id.empty() || !attackReady(game,Permissions(game)) ||
        workforce::contains(game.at("commandIds"),command)) return false;
    auto &animals=game.at("raid").at("animals");
    const double now=game.at("elapsed");
    for (size_t i=0;i<starts.size();++i) {
        auto &a=animals.at(first+i);
        if (!bodies[i] || a.at("id")!=id || !attackable(a,now)) continue;
        const auto &species=definition(a.at("species"));
        const double health=std::max(0.,a.value("magicHealth",species.resilience)-recipe::magicDamage);
        const double x=a.at("x"),z=a.at("z"),ground=spatial_surface_anywhere(float(x),float(z));
        if (!std::isfinite(ground)) return false;
        const double y=ground+species.body,impact=simtime::after(now,recipe::magicImpact);
        const Json point={{"x",x},{"y",y},{"z",z}};
        const auto &center=waveCenter(game,focus);
        const auto eye=attackOrigin(game,center,input,x,ground,z,a.at("radius"));
        const double length=std::hypot(x-eye.x,y-eye.y,z-eye.z);
        const Json origin={{"x",eye.x},{"y",eye.y},{"z",eye.z}};
        const Json direction={{"x",(x-eye.x)/length},{"y",(y-eye.y)/length},{"z",(z-eye.z)/length}};
        // A command may arrive with the very first publication of a wave.
        // Establish route ownership before the cast, without advancing time.
        begin(game,center,flight);
        // A body waiting for rubble to clear already owns a stationary
        // reservation. A concurrent spell must not interrupt it twice.
        if (!a.contains("waitingForBreach")) spatial::interruptAnimal(starts[i],health==0);
        if (!health) {
            a.erase("waitingForBreach");
            starts[i].crop=0;
        }
        const Json hit={{"at",now},{"impactAt",impact},{"point",point},{"direction",direction},
                        {"intensity",1},{"ground",ground},{"health",health},{"origin",origin}};
        a.update(Json{{"magicHealth",health},{"magicImpact",hit},{"status",health==0?"retreating":"waiting"},
                      // Reuse the persisted deadline and its existing route interruption.
                      // It covers the whole flight, fall and rise, including the final retreat.
                      {"magicStunUntil",std::max(simtime::after(now,species.stun),
                                                 simtime::after(impact,motion::knockdown::seconds))},
                      {"attackId",nullptr},{"attackRemaining",0},{"hitApplied",false},{"targetId",nullptr}});
        workforce::Encounters::finish(game);
        game["guardianAttackStartedAt"]=now;
        game.at("commandIds").push_back(command);
        workforce::publishEvent(game,{{"type","GuardianMagicHit"},{"targetId",id},{"species",a.at("species")},
            {"damage",recipe::magicDamage},{"health",health},{"presentation",{{"x",x},{"y",y},{"z",z},
                {"elapsed",now},{"cueAt",impact},{"direction",direction},{"origin",origin}}}});
        if (!health) workforce::publishEvent(game,{{"type","AnimalRetreating"},{"targetId",id},
            {"species",a.at("species")},{"hitsRemaining",a.at("hitsRemaining")},{"reason","magic-resilience-exhausted"}});
        workforce::publishEvent(game,{{"type","SpellActivated"},{"kind","attack"},{"targetId",id},{"commandId",command},
            {"x",x},{"z",z},{"presentation",{{"elapsed",now},{"cueAt",simtime::after(now,recipe::magicRelease)},
                {"origin",origin},{"contact",point}}}});
        return true;
    }
    return false;
}

simtime::Tick Wave::advanceMicros(Json &game,simtime::Tick delta,std::uint64_t &nextBody,
                     std::optional<Flight> flight) {
    using namespace simtime;
    if (!delta) return 0;
    if (bodies.empty() && !enter(game,game.at("raid").at("daytime"),nextBody))
        throw std::invalid_argument("Unresolved wave entry");
    auto &animals=game.at("raid").at("animals");
    if (animals.size()!=first+starts.size()) throw std::invalid_argument("Unresolved animal targets");
    auto &center=waveCenter(game,focus);
    begin(game,center,flight);
    std::vector<Json*> destinations(starts.size(),&center);
    std::vector<std::pair<Json*,spatial::SolidGoal>> defenses;
    auto bind=[&](size_t i,const spatial::SolidGoal &wall,bool afterBreach) {
        if (!wall.id) { destinations[i]=&center; return; }
        auto &structures=game.at("structures");
        auto found=std::find_if(structures.begin(),structures.end(),[&](const Json &s){
            return s.at("kind")=="wall" && number(s.at("id"))==wall.id;
        });
        if (found==structures.end()) throw std::logic_error("Lost wave defense");
        destinations[i]=&*found;
        if (std::none_of(defenses.begin(),defenses.end(),[&](const auto &d){return d.first==&*found;})) {
            if (afterBreach) spatial::exposeSolid(wall);
            defenses.emplace_back(&*found,wall);
        }
    };
    auto bindCrop=[&](size_t i) {
        auto &plants=game.at("plants");
        auto p=std::find_if(plants.begin(),plants.end(),[&](const auto &v){return number(v.at("id"))==starts[i].crop;});
        if (p==plants.end()) throw std::logic_error("Lost crop destination");
        destinations[i]=&*p;
    };
    for (size_t i=0;i<starts.size();++i) {
        if (starts[i].crop) bindCrop(i);
        else bind(i,starts[i].wall,false);
    }
    auto viable=[&](size_t i) {
        return starts[i].crop?destinations[i]->at("alive")==true:destinations[i]->at("status")=="intact";
    };
    // The old strike owns no part of the next approach. Expose a new
    // defense only on a fresh sweep after the rubble has cleared.
    auto advanceThroughBreach=[&](size_t i,const Json &a,bool retarget=false) {
        auto next=starts[i];
        const Point from{a.at("x"),a.at("z")};
        Point end{next.centerX,next.centerZ};
        const double radius=a.at("radius");
        if (retarget) {
            // The first service point was approached from the spawn. The
            // crop may have brought the body around the opposite corner.
            const auto hull=terrain::centerFootprint(center,game.at("villages").front(),game);
            if (!spatial::servicePoint(hull,from,radius+.5,end)) return false;
            next.centerX=end[0];
            next.centerZ=end[1];
        }
        std::vector<walls::Defense> remaining;
        for (const auto &row:game.at("structures")) if (walls::standing(row))
            remaining.push_back({walls::physicalSpan(row),&row});
        next.wall=walls::intercept(remaining,from,end,radius);
        next.x=end[0];
        next.z=end[1];
        // Do not hand two attackers the same stopping point.
        bool vacant=true;
        for (size_t j=0;j<starts.size();++j) if (j!=i && bodies[j]) {
            const auto &peer=animals[first+j];
            if (next.wall.id && next.wall.id==starts[j].wall.id && peer.at("status")!="retreating") return false;
            const double gap=radius+peer.at("radius").get<double>()+spatial::attackSiteMargin;
            if (spatial::clearance({from,end},{peer.at("x"),peer.at("z")})<=gap ||
                spatial::clearance({from,end},{starts[j].x,starts[j].z})<=gap) vacant=false;
        }
        if (!vacant || spatial::distance(from,end)<=.01 ||
            !spatial::clearAnimalPassage(next,from[0],from[1],radius)) return false;
        bind(i,next.wall,true);
        starts[i]=next;
        return true;
    };
    // Rebuild a short list of transition owners, independent of attackers.
    // The footprint type only affects the final spatial mutation.
    struct Transition { Json *row; lifetime::Durability life; spatial::SolidGoal solid; };
    std::vector<Transition> pending;
    for (auto &row:game.at("structures")) if (row.at("status")=="collapsing")
        pending.push_back({&row,lifetime::read(row),&row==&center?spatial::SolidGoal{}:walls::solidGoal(row)});
    for (size_t i=0;i<starts.size();++i) {
        auto &a=animals[first+i];
        if (bodies[i]) redirect(game,starts[i],a,focus,shield::active(game));
        if (!bodies[i] || a.at("status")!="walking" || a.at("hitApplied")!=true) continue;
        const bool retreat=a.at("hitsRemaining")==0;
        spatial::continueAnimal(starts[i],number(a.at("attackId")),retreat,focus);
        if (retreat) retire(game,a,"budget-exhausted");
        else if (spatial::animalPose(starts[i].actor).arrived) beginHit(game,a,starts[i].actor);
        else throw std::logic_error("Repeat strike lost contact");
    }
    const Tick from=ticks(game.at("elapsed")),end=plus(from,delta);
    Tick current=from;
    while (current<end) {
        Tick at=std::min(end,current+100'000);
        const auto dayTime=ticks(game.at("time"));
        constexpr Tick cycle=workforce::model::calendar::cycleSeconds*second;
        if (dayTime<cycle) at=std::min(at,current+(cycle-dayTime));
        bool protectedStep=false;
        if (const auto *spell=shield::active(game)) {
            protectedStep=true;
            at=std::min(at,current+std::max<Tick>(1,ticks(spell->at("remaining"))));
        }
        for (size_t i=0;i<starts.size();++i) {
            if (!bodies[i]) continue;
            const auto &animal=animals[first+i];
            if (animal.contains("magicStunUntil")) {
                at=std::min(at,ticks(animal.at("magicStunUntil")));
                continue;
            }
            if (animal.contains("waitingForBreach")) continue;
            const auto pose=spatial::animalPose(starts[i].actor);
            // A geometric arrival can fall between ticks. Select the first
            // tick on or after contact, never an earlier position.
            if (pose.until>seconds(current)) {
                const Tick until=ticks(pose.until);
                at=std::min(at,until+(seconds(until)<pose.until));
            }
        }
        for (const auto &t:pending) {
            const auto &timer=t.life.transition;
            at=current+timer.limit(at-current);
            // Occupied polygon mutation can certify at most 20 ms at once.
            if (!t.solid.id && timer.micros<=120'000) at=std::min(at,current+20'000);
        }
        if (at<=current) throw std::logic_error("Non-progressing raid clock");
        const auto dt=at-current;
        const double step=seconds(dt),now=seconds(at);
        const bool ruined=std::any_of(pending.begin(),pending.end(),[&](const auto &t){
            return !t.solid.id && dt==t.life.transition.micros;
        });
        workforce::Encounters encounters(game);
        spatial::advanceAnimals(now,ruined?focus:0);
        if (flight) flight->routes.flightStep(game,flight->arrivals,step);
        game.at("time")=seconds(std::min(cycle,ticks(game.at("time"))+dt));
        current=at;
        game.at("elapsed")=now;
        workforce::power::elapse(game,step);
        const bool expired=protectedStep && !shield::active(game);
        bool completed=false;
        for (auto &[row,life,solid]:pending) {
            const bool finished=life.advance(dt);
            lifetime::write(*row,life);
            if (!finished) continue;
            completed=true;
            row->erase("gateTravel");
            if (solid.id) spatial::retireSolid(solid);
            workforce::publishEvent(game,{{"type","StructureRuined"},{"targetId",row->at("id")},
                {"structureKind",row->at("kind")},{"presentation",{{"x",row->at("x")},{"z",row->at("z")}}}});
            workforce::loseBlessing(game,*row,false);
        }
        if (completed) pending.erase(std::remove_if(pending.begin(),pending.end(),[](const auto &t){
            return !t.life.transition.pending();
        }),pending.end());
        bool impact=false;
        for (size_t i=0;i<starts.size();++i) {
            if (!bodies[i]) continue;
            auto &a=animals[first+i];
            if (a.contains("magicStunUntil") || a.contains("waitingForBreach")) {
                if (a.contains("magicStunUntil") && current<ticks(a.at("magicStunUntil"))) continue;
                a.erase("magicStunUntil");
                if (a.contains("waitingForBreach")) {
                    if (center.at("status")=="intact" && destinations[i]->at("status")=="collapsing") continue;
                    a.erase("waitingForBreach");
                    if (center.at("status")=="intact" && a.at("status")!="retreating") {
                        if (!advanceThroughBreach(i,a)) retire(game,a,"breach-blocked");
                    }
                }
                const bool leave=a.at("status")=="retreating" || center.at("status")!="intact" ||
                                 !viable(i);
                if (leave) spatial::resumeAnimal(starts[i],a.at("heading"),0);
                else resumeApproach(game,starts[i],a,focus,shield::active(game),a.at("heading"));
                if (!leave && a.at("status")!="retreating") {
                    a["status"]="walking";
                    a["targetId"]=destinations[i]->at("id");
                } else if (a.at("status")!="retreating") retire(game,a,"center-lost");
            }
            const auto actor=starts[i].actor;
            const auto pose=spatial::animalPose(actor);
            const bool spent=flight && !pose.pending && a.at("status")!="retreating" &&
                a.at("hitsRemaining")>0 && encounters.meet(game,flight->routes,flight->arrivals,a,pose.x,pose.z,pose.yaw);
            a["x"]=pose.x;
            a["z"]=pose.z;
            a["heading"]=pose.yaw;
            a["motionPhase"]=pose.phase;
            if (spent) {
                if (a.at("status")=="attacking" && now==pose.until)
                    spatial::finishAnimalStrike(actor,number(a.at("attackId")));
                spatial::interruptAnimal(starts[i],true);
                spatial::resumeAnimal(starts[i],pose.yaw,0);
                starts[i].crop=0;
                a.update(Json{{"attackId",nullptr},{"attackRemaining",0},{"hitApplied",false}});
                retire(game,a,"budget-exhausted");
                continue;
            }
            if (a.at("status")=="retreating") {
                if (!pose.arrived) continue;
                spatial::retireAnimal(starts[i]);
                bodies[i]=0;
                a["status"]="gone";
                continue;
            }
            // A granted approach or strike may finish normally after dawn.
            // A stationary request that never acquired a route has no attack
            // to settle. Return the body to its own exit without a debit.
            if (pose.pending && game.at("time")>=workforce::model::calendar::cycleSeconds) {
                spatial::withdrawAnimal(starts[i]);
                starts[i].crop=0;
                retire(game,a,"unclaimed-at-dawn");
                continue;
            }
            if (a.at("status")=="attacking") {
                a["attackRemaining"]=seconds(ticks(pose.until)-current);
                if (now==pose.until) {
                    if (center.at("status")=="intact" && viable(i)) {
                        hitTarget(game,a,*destinations[i],starts[i],flight?&flight->routes:nullptr);
                        if (!starts[i].crop && destinations[i]->at("status")=="collapsing")
                            pending.push_back({destinations[i],lifetime::read(*destinations[i]),starts[i].wall});
                        impact=true;
                    } else {
                        // Another animal delivered the decisive blow at this
                        // same instant. Release the strike without charging it.
                        spatial::finishAnimalStrike(actor,number(a.at("attackId")));
                        if (starts[i].crop) spatial::interruptAnimal(starts[i],false);
                        a["status"]="walking";
                        a["hitApplied"]=true;
                    }
                }
            } else if (pose.arrived && center.at("status")=="intact" && viable(i)) beginHit(game,a,actor);
            else a["status"]=pose.running?"entering":"walking";
        }
        if (impact) for (size_t i=0;i<starts.size();++i) {
            auto &site=starts[i];
            auto &a=animals[first+i];
            if (!bodies[i] || !site.crop || a.at("status")=="retreating") continue;
            const bool struck=a.at("hitApplied")==true;
            if (!struck && viable(i) && cropsExposed(game.at("raid"))) continue;
            if (!struck) spatial::interruptAnimal(site,false);
            site.crop=0;
            site.x=site.centerX;
            site.z=site.centerZ;
            destinations[i]=&center;
            a["targetId"]=nullptr;
            if (a.contains("magicStunUntil")) continue;
            const auto yaw=a.at("heading").get<double>();
            bool leave=a.at("hitsRemaining")==0 || center.at("status")!="intact";
            if (!leave && cropsExposed(game.at("raid")) &&
                spatial::approachCrop(site,yaw,focus,starts)) {
                bindCrop(i);
                a["status"]="walking";
                a.erase("approachShieldId");
                redirect(game,site,a,focus,shield::active(game));
            }
            else {
                if (!leave && !advanceThroughBreach(i,a,true)) leave=true;
                if (leave) spatial::resumeAnimal(site,yaw,0);
                else resumeApproach(game,site,a,focus,shield::active(game),yaw);
            }
            if (a.at("status")=="retreating") continue;
            if (leave) retire(game,a,a.at("hitsRemaining")==0?"budget-exhausted":"no-reachable-target");
            else a.update(Json{{"status","walking"},{"targetId",destinations[i]->at("id")},
                               {"attackRemaining",0},{"attackId",nullptr},{"hitApplied",false}});
        }
        if (expired && center.at("status")=="intact") {
            for (size_t i=0;i<starts.size();++i) if (bodies[i] && animals[first+i].at("hitApplied")!=true)
                redirect(game,starts[i],animals[first+i],focus,nullptr);
        }
        if (impact && !pending.empty()) {
            // Transfer every outstanding approach and swing at this boundary.
            // Rebuilding the target list next frame could redirect an existing
            // strike to a different center without walking to it.
            for (size_t i=0;i<starts.size();++i) {
                auto &a=animals[first+i];
                if (!bodies[i] || a.at("status")=="retreating") continue;
                if (center.at("status")=="intact" && viable(i)) continue;
                starts[i].crop=0;
                const char *reason=center.at("status")=="intact"?"wall-lost":"center-lost";
                if (center.at("status")=="intact" && a.at("hitsRemaining")>0 &&
                    !starts[i].crop && destinations[i]->at("status")=="collapsing") {
                    if (!a.contains("waitingForBreach") && !a.contains("magicStunUntil"))
                        spatial::interruptAnimal(starts[i],false);
                    a.update(Json{{"waitingForBreach",true},{"status","waiting"},{"attackRemaining",0},
                                  {"attackId",nullptr},{"hitApplied",false},{"targetId",nullptr}});
                    continue;
                }
                if (a.contains("magicStunUntil") || a.contains("waitingForBreach")) {
                    retire(game,a,reason);
                    continue;
                }
                if (a.at("status")=="walking" && a.at("hitApplied")==true)
                    spatial::continueAnimal(starts[i],number(a.at("attackId")),true,focus);
                else spatial::withdrawAnimal(starts[i]);
                retire(game,a,reason);
            }
        }
        workforce::Encounters::finish(game);
        if (pending.empty() &&
            std::none_of(bodies.begin(),bodies.end(),[](auto id){return id!=0;})) {
            bodies.clear();
            starts.clear();
            moving=false;
            auto &raid=game.at("raid");
            const bool lost=!activeCenter(game);
            // A second formation can arrive before civilian work resumes.
            // Transfer its previously orphaned work at the loss boundary.
            if (center.at("status")=="ruined") {
                workforce::WorkRoutes::retireOrders(game);
                dawn::reassignFarm(game,farmService);
                for (auto &worker:game.at("workers")) {
                    if (worker.at("centerId")!=center.at("id")) continue;
                    const auto &door=workforce::entrance(game,worker);
                    if (const auto *next=servingCenter(game,door.at("x"),door.at("z")))
                        worker["centerId"]=next->at("id");
                    else worker["displacedDay"]=game.at("day");
                }
            }
            if (lost || !raid.contains("waves") || raid.at("waveIndex").get<size_t>()+1>=raid.at("waves").size()) {
                raid=nullptr;
                workforce::publishEvent(game,{{"type","RaidEnded"}});
                if (!lost) {
                    for (auto &crate:game.at("crates")) {
                        if (workforce::present(crate,"carrierId") || workforce::present(crate,"delivered")) continue;
                        const auto &tasks=game.at("tasks");
                        if (std::any_of(tasks.begin(),tasks.end(),[&](const auto &task){
                            return task.at("kind")=="crate" && task.at("targetId")==crate.at("id");
                        })) continue;
                        const auto *next=servingCenter(game,crate.at("x"),crate.at("z"));
                        crate["centerId"]=next?next->at("id"):Json(nullptr);
                        if (next)
                            workforce::enqueueTask(game,next->at("id"),"crate",crate.at("id"));
                    }
                }
                if (lost && workforce::coins(game.at("ledger"))<workforce::model::centerPrice) {
                    game["result"]="defeat";
                    workforce::publishEvent(game,{{"type","GameOver"}});
                    dawn::retire(game);
                }
            }
            return current-from;
        }
        if ((impact || completed) && current<end) return current-from;
    }
    return delta;
}

void Wave::project(const Json &game,Json &actors) const {
    if (bodies.empty()) return;
    const auto &animals=game.at("raid").at("animals");
    if (animals.size()!=first+bodies.size()) throw std::logic_error("Lost wave membership");
    for (size_t i=0;i<bodies.size();++i) {
        if (!bodies[i]) continue;
        SpatialBodyView body;
        const auto &a=animals[first+i];
        if (!spatialReadBody(bodies[i],body) || body.kind!=1 || body.r!=a.at("radius"))
            throw std::logic_error("Lost animal body");
        actors.push_back({{"id",a.at("id")},{"species",a.at("species")},{"status",a.at("status")},
                          {"x",body.x},{"z",body.z},{"heading",a.at("heading")},{"motionPhase",a.at("motionPhase")},
                          {"path",nullptr}});
        if (a.contains("magicImpact")) {
            actors.back()["radius"]=a.at("radius");
            actors.back()["magicImpact"]=a.at("magicImpact");
            if (a.contains("magicStunUntil")) actors.back()["magicStunUntil"]=a.at("magicStunUntil");
        }
        if (a.at("status")=="attacking") for (auto key:{"animation","attackId","attackDuration","attackRemaining"})
            actors.back()[key]=a.at(key);
    }
}
} // namespace wild::campaign::raids
