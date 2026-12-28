#include "raid-entry.h"
#include "view.h"
#include "../world-terrain-state.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include "../../../src/world/wild-engine/spatial-dynamic-bodies.h"

extern "C" {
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
    Point entry,exit;
    double heading;
};
const recipe::Animal &definition(const Json &id) {
    for (const auto &a:recipe::animals) if (a.id==id) return a;
    throw std::invalid_argument("Unknown raid species");
}

struct Formation {
    std::vector<std::uint64_t> bodies;
    std::vector<Site> sites;
    ~Formation() {
        for (auto id:bodies) spatial_body_remove(double(id));
    }
    bool place(const recipe::Animal &a,Point focus,const spatial::Polygon &hull,
               double direction,double distance,std::uint64_t id) {
        const double x=std::sin(direction),z=std::cos(direction);
        const Point start{focus[0]+x*distance,focus[1]+z*distance};
        const Point exit{start[0]+x*3,start[1]+z*3};
        for (const auto &other:sites)
            if (std::hypot(start[0]-other.entry[0],start[1]-other.entry[1])<=a.body+other.species.body+1) return false;

        // A visible patch of land can be on the wrong side of a river.
        // Require a swept path to the perimeter AND the authored escape
        // distance, using the exact same footprint as the execution profile.
        Point service;
        if (!spatial::servicePoint(hull,start,a.body+.5,service)) return false;
        auto swept=[&](Point end) {
            return spatial_animal_attack_segment_clear(start[0],start[1],end[0],end[1],a.body)==1;
        };
        if (!swept(exit) || !swept(service) || !spatialAdmitAnimal(id,start[0],start[1],a.body)) return false;
        bodies.push_back(id);
        sites.push_back({a,start,exit,std::atan2(service[0]-start[0],service[1]-start[1])});
        return true;
    }
    bool select(const Json &group,const Json &center,const spatial::Polygon &hull,
                int side,std::uint64_t nextBody) {
        // With no camera hint, prefer the seeded approach and expand to
        // neighboring directions in pairs. Failed probes never draw again.
        const Point focus{center.at("x"),center.at("z")};
        constexpr double pi=3.14159265358979323846;
        bodies.reserve(group.size());
        sites.reserve(group.size());
        for (const auto &id:group) {
            const auto &a=definition(id);
            if (spatial_build_nav_profile(a.context,float(a.body),0)<=0) return false;
            bool placed=false;
            for (double d:{10.+a.body,14.+a.body,18.+a.body}) {
                for (int i=0;i<64;++i) {
                    const int offset=(i%2?(i+1)/2:-i/2);
                    const double seed[]={-pi*.5,pi*.5,pi,0.};
                    const double angle=seed[side]+pi*offset/32;
                    if (place(a,focus,hull,angle,d,nextBody+bodies.size())) { placed=true; break; }
                }
                if (placed) break;
            }
            if (!placed) return false;
        }
        return true;
    }
};
Json position(Point p) { return {{"x",p[0]},{"z",p[1]}}; }
} // namespace

Wave::~Wave() {
    for (auto id:bodies) spatial_body_remove(double(id));
}

bool Wave::enter(Json &game,bool daytime,std::uint64_t &nextBody) {
    if (!bodies.empty() || workforce::present(game,"raid")) return false;
    auto &plan=game.at(daytime?"dayPlan":"nightPlan");
    if (plan.is_null() || plan.at("done")==true || plan.at("at")>game.at("time")) return false;
    const auto &group=plan.at("group");
    if (!group.is_array() || group.empty() || group.size()>recipe::activeWaveLimit) return false;
    // A civilian already outside needs an atomic flight transition. Keep the
    // pending group intact until that transition is supported.
    for (const auto &w:game.at("workers"))
        if (w.at("status")!="home" && w.at("status")!="gone") return false;
    const auto *center=activeCenter(game);
    if (!center) return false;
    const auto hull=terrain::centerFootprint(*center,game.at("villages").front(),game);
    Draws random{game.at("rng").get<std::uint32_t>()};
    Formation formation;
    const bool ready=formation.select(group,*center,hull,random.index(4),nextBody);
    if (spatial_select_nav_profile_index(1)<=0) throw std::runtime_error("Worker profile unavailable after raid selection");
    if (!ready) return false;

    const auto day=game.at("day").get<int>();
    const auto raidId="raid-"+std::to_string(day)+(daytime?"-day":"-night");
    Json raid={{"id",raidId},{"encounters",Json::array()},{"reservations",Json::object()},{"daytime",daytime},
               {"animals",Json::array()}};
    if (plan.value("pressureVersion",0)==1) {
        raid["waves"]=plan.at("waves");
        raid["waveIndex"]=0;
        raid["pressureFacts"]=plan.at("pressureFacts");
    }
    int living=0,wounded=0;
    for (const auto &crop:game.at("plants")) if (crop.at("alive")==true) {
        ++living;
        if (crop.value("attackHits",0)>0) ++wounded;
    }
    if (!daytime && plan.value("introductory",false)) {
        raid["introPlantCount"]=living;
        raid["introCropLimit"]=std::max(0,std::min(living-1,(living+4)/5));
        raid["introCropsDestroyed"]=0;
    }
    Json records=Json::array();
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
        animal.update(Json{{"status","entering"},{"x",site.entry[0]},{"z",site.entry[1]},{"heading",site.heading},
            {"motionPhase",0},{"radius",a.body},{"targetId",nullptr},{"reservation",nullptr},{"path",nullptr},
            {"attackRemaining",0},{"attackId",nullptr},{"hitApplied",false}});
        raid.at("animals").push_back(std::move(animal));
    }
    Json facts={{"id",raidId},{"day",day},{"daytime",daytime},{"elapsed",game.at("elapsed")},{"waveIndex",0},
                {"pressureFacts",raid.value("pressureFacts",Json(nullptr))},{"exposedLiving",living},
                {"exposedWounded",wounded},{"actors",std::move(records)}};
    game.at("raid")=std::move(raid);
    game.at("rng")=random.state;
    game.at("nextId")=next;
    plan["done"]=true;
    workforce::publishEvent(game,{{"type","RaidSpawned"},{"raidFacts",std::move(facts)}});
    bodies.swap(formation.bodies);
    nextBody+=bodies.size();
    return true;
}

void Wave::project(const Json &game,Json &actors) const {
    if (bodies.empty()) return;
    const auto &animals=game.at("raid").at("animals");
    if (animals.size()!=bodies.size()) throw std::logic_error("Lost wave membership");
    for (size_t i=0;i<bodies.size();++i) {
        SpatialBodyView body;
        const auto &a=animals[i];
        if (!spatialReadBody(bodies[i],body) || body.kind!=1 || body.r!=a.at("radius"))
            throw std::logic_error("Lost animal body");
        actors.push_back({{"id",a.at("id")},{"species",a.at("species")},{"status",a.at("status")},
                          {"x",body.x},{"z",body.z},{"heading",a.at("heading")},{"motionPhase",a.at("motionPhase")},
                          {"path",nullptr}});
    }
}
} // namespace wild::campaign::raids
