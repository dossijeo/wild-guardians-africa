#include "placement.h"
#include "shift.h"
#include "view.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include <limits>
#include <optional>
#include <set>

extern "C" {
int spatial_world_route_cached(float,float,float,float);
float spatial_surface_anywhere(float,float);
int spatial_remove_prop(int,int,int);
int spatial_build_nav(float,int);
float *spatial_polygon_input_ptr(int);
int spatial_add_polygon(int,int);
int spatial_install_work_center_polygon(int,int);
}

namespace wild::campaign {
namespace {
using terrain::Point;
using Polygon = std::vector<Point>;
using spatial::distance;
using spatial::clearance;
using spatial::Plot;
namespace model = workforce::model;

Point location(const Json &item) { return {item.at("x"),item.at("z")}; }
void commitProps(Json &draft,const Plot &plot) {
    for (const auto &p : plot.remove) {
        if (spatial_remove_prop(p.group,p.gx,p.gz)!=1) throw std::runtime_error("Lost placement prop");
        draft.at("suppressed").push_back("spatial:"+std::to_string(p.group)+":"+std::to_string(p.gx)+":"+std::to_string(p.gz));
    }
}

bool inLessonRange(const Json &game,Point p) {
    const auto &lesson=game.at("tutorial");
    if (game.at("day")!=1 || lesson.value("basicSkipped",false) || lesson.at("step")!="center") return true;
    for (const auto &s : game.at("structures"))
        if (s.at("kind")=="center" && s.at("status")!="ruined") return true;
    const auto &v=game.at("villages").front();
    const auto entry=location(v.contains("entry")?v.at("entry"):v);
    double limit=model::firstCenterRadius;
    if (workforce::present(v,"center")) limit=std::max(limit,distance(entry,location(v.at("center")))+8.);
    return distance(entry,p)<=limit;
}

Point servicePoint(Point origin,double right,double yaw=0) {
    const double offset=right+.8;
    return {origin[0]+offset*std::cos(yaw),origin[1]-offset*std::sin(yaw)};
}

struct Candidate {
    Plot plot;
    std::string village,culture;
    double cost;
};

std::optional<Candidate> chooseCenter(const Json &game,Point request) {
    std::optional<Candidate> best;
    for (const auto &v : game.at("villages")) {
        const auto id=v.at("id").get<std::string>();
        const auto culture=v.value("culture",game.at("culture").get<std::string>());
        auto shape=[&](Point p) {
            return Plot(p,terrain::centerFootprint({{"x",p[0]},{"z",p[1]},{"culture",culture}},v,game));
        };
        auto valid=[&](Plot &plot) {
            for (const auto &p : game.at("plants"))
                if (p.at("alive")==true && clearance(plot.hull,location(p))<.4) return false;
            return plot.buildable();
        };
        auto plot=shape(request);
        if (!plot.dry()) {
            // Search nearby dry ground only when the requested footprint is wet.
            const double limit=.2*std::max(plot.high[0]-plot.low[0],plot.high[1]-plot.low[1]);
            bool found=false;
            for (int ring=1;ring<=8 && !found;++ring) for (int angle=0;angle<32;++angle) {
                const double r=limit*ring/8, a=angle*3.14159265358979323846/16;
                auto candidate=shape({request[0]+r*std::cos(a),request[1]+r*std::sin(a)});
                if (candidate.dry() && valid(candidate)) {
                    plot=std::move(candidate); found=true; break;
                }
            }
            if (!found) continue;
        } else if (!valid(plot)) continue;
        if (!inLessonRange(game,plot.at)) continue;
        auto entry=location(v.contains("entry")?v.at("entry"):v);
        const auto cost=plot.route(entry,servicePoint(plot.at,plot.high[0]-plot.at[0]));
        if (std::isfinite(cost) && (!best || cost<best->cost || (cost==best->cost && id<best->village)))
            best=Candidate{std::move(plot),id,culture,cost};
    }
    return best;
}
} // namespace

void Placement::install(const Polygon &polygon,bool center) {
    const auto n=int(polygon.size());
    auto *target=spatial_polygon_input_ptr(n);
    if (!target) throw std::invalid_argument("Invalid building polygon");
    for (auto point : polygon) { *target++=float(point[0]); *target++=float(point[1]); }
    const auto id=center ? spatial_install_work_center_polygon(n,++centers) : spatial_add_polygon(n,0);
    if (id<=0) throw std::runtime_error("Building registration failed");
}

void Placement::prepare(const Json &game) {
    if (ready) return;
    for (const auto &v : game.at("villages")) {
        for (const auto &building : v.at("buildings")) {
            if (building.at("kind")=="Zona común") continue;
            Polygon polygon;
            for (const auto &p : building.at("footprint")) polygon.push_back(location(p));
            install(polygon,false);
        }
    }
    for (const auto &s : game.at("structures")) {
        if (s.at("status")=="ruined") continue;
        if (s.at("kind")!="center") throw std::invalid_argument("Unsupported obstacle");
        install(terrain::centerFootprint(s,game.at("villages").front(),game),true);
    }
    if (spatial_build_nav(float(model::workerRadius),1)<=0)
        throw std::runtime_error("Worker navigation unavailable");
    ready=true;
}

terrain::Point centerEntrance(const Json &game,const Json &center) {
    const auto &v=game.at("villages").front();
    const auto hull=terrain::centerFootprint({{"x",0},{"z",0},{"culture",center.at("culture")}},v,game);
    double right=0;
    for (auto p:hull) right=std::max(right,p[0]);
    return servicePoint(location(center),right,center.value("yaw",0.));
}

void Placement::prepareMotion(const Json &game) {
    if (motionPrepared) return;
    prepare(game);
    // Clearance proofs also sample the ground around the start of the path.
    // A village entrance can lie outside the planting neighborhood.
    for (const auto &v : game.at("villages")) neighborhood(location(v.contains("entry")?v.at("entry"):v));
    if (const auto *center=activeCenter(game)) neighborhood(location(*center));
    motionPrepared=true;
}

void Placement::neighborhood(Point at) {
    const int ax=map.coordinate(at[0]), az=map.coordinate(at[1]);
    if (loaded && ax==lastX && az==lastZ) return;
    for (int z=az-1;z<=az+1;++z) for (int x=ax-1;x<=ax+1;++x) map.load(x,z);
    loaded=true; lastX=ax; lastZ=az;
}

Json Placement::guide(const Json &game,const std::string &tool) {
    const auto &lesson=game.at("tutorial");
    if (game.at("day")!=1 || workforce::present(game,"result") || lesson.value("basicSkipped",false) ||
        lesson.at("step")!=tool || (tool!="center" && tool!="plant")) return nullptr;
    if (workforce::contains(lesson.at("dismissed"),"basic."+tool+":") &&
        !workforce::contains(lesson.at("guideAfterAuto"),"basic."+tool)) return nullptr;
    const auto &v=game.at("villages").front();
    const auto *center=activeCenter(game);
    if ((tool=="center")==bool(center)) return nullptr;
    if (center) for (const auto &p : game.at("plants")) if (p.at("alive")==true) return nullptr;
    prepare(game);
    auto target=[&](Point p) -> Json {
        const double ground=spatial_surface_anywhere(float(p[0]),float(p[1]));
        if (!std::isfinite(ground)) return nullptr;
        return {{"kind",center?"tap":"point"},{"target",tool+"-site"},{"minimumScreenHeight",40},
                {"position",Json::array({p[0],ground+.025,p[1]})}};
    };
    auto centerCandidate=[&](Point p) -> Json {
        neighborhood(p);
        auto plan=chooseCenter(game,p);
        return plan ? target(plan->plot.at) : Json(nullptr);
    };
    if (!center && workforce::present(v,"center")) {
        const auto suggested=centerCandidate(location(v.at("center")));
        if (!suggested.is_null()) return suggested;
    }
    const auto origin=center ? location(*center) : location(v.contains("entry")?v.at("entry"):v);
    const auto shape=terrain::centerFootprint({{"x",0},{"z",0},{"culture",center?center->at("culture"):v.at("culture")}},v,game);
    double radius=0;
    for (auto p : shape) {
        radius=std::max(radius,std::hypot(p[0],p[1]));
    }
    const Point departure=center ? centerEntrance(game,*center) : origin;
    constexpr double clearanceRadius=3.6;
    const int rings=center?std::max(8,int(std::ceil(radius+clearanceRadius+1.5))):8;
    std::set<Point> tested;
    for (int ring=1;ring<=rings;++ring) for (int i=0;i<16;++i) {
        const double angle=i*3.14159265358979323846/8;
        const double d=ring+(center ? .5 : radius);
        Point p{origin[0]+d*std::sin(angle),origin[1]+d*std::cos(angle)};
        if (!center) {
            auto result=centerCandidate(p);
            if (!result.is_null()) return result;
            continue;
        }
        // The guiding hand needs space above the ground. This clearance
        // is not a restriction on where the player can plant a seed.
        for (auto &v : p) v=std::floor(v/1.5+.5)*1.5;
        if (!tested.insert(p).second) continue;
        neighborhood(p);
        if (spatial::diskAvailable(float(p[0]),float(p[1]),clearanceRadius)!=1) continue;
        if (spatial_world_route_cached(float(departure[0]),float(departure[1]),float(p[0]),float(p[1]))>0)
            return target(p);
    }
    return nullptr;
}

bool Placement::place(Json &game,const Json &input,const std::string &command) {
    const auto &action=input.at("action");
    const bool plant=action=="plant";
    const Permissions permissions(game);
    if (!(plant ? permissions.work() : permissions.buildCenter())) return false;
    const auto &v=game.at("villages").front();
    if (action=="recommended" && !workforce::present(v,"center")) return false;
    const auto at=location(action=="recommended" ? v.at("center") : input);
    if (!std::isfinite(at[0]) || !std::isfinite(at[1]) || !inLessonRange(game,at)) return false;
    const int crop=plant?input.at("crop").get<int>():0;
    if (crop<0 || size_t(crop)>=std::size(model::crops)) return false;
    const auto &spec=model::crops[crop];
    const int price=plant ? spec.cost : model::centerPrice;
    const auto &ledger=game.at("ledger");
    if (workforce::coins(ledger)<price+std::min(model::terms.young,model::terms.older) ||
        ledger.at("entries").contains(command) || workforce::contains(game.at("commandIds"),command)) return false;
    // Keep requests in the active region until the sector streamer can open
    // remote neighborhoods. A missing chunk is never evidence of free space.
    if (!map.covers(at[0],at[1])) return false;
    for (const auto &s : game.at("structures"))
        if (s.at("kind")!="center" && s.at("status")!="ruined") return false;
    prepare(game);
    neighborhood(at);

    Json draft=game;
    auto &step=draft.at("tutorial").at("step");
    const auto next=draft.at("nextId").get<std::uint64_t>();
    draft.at("nextId")=next+1;
    workforce::charge(draft,command,price);
    if (plant) {
        for (const auto &p : game.at("plants"))
            if (p.at("alive")==true && distance(at,location(p))<1.1) return false;
        Plot plot(at,{});
        if (!plot.plantable()) return false;
        const Json *center=activeCenter(game);
        for (const auto &s : game.at("structures")) {
            if (s.at("kind")!="center" || s.at("status")!="intact") continue;
            auto current=distance(at,location(s)), best=distance(at,location(*center));
            if (current<best || (current==best && s.at("id")<center->at("id"))) center=&s;
        }
        const auto id="plant-"+std::to_string(next);
        Json water=Json::array();
        for (int i=0;i<spec.waters;++i)
            water.push_back({{"at",i*workforce::duration(spec.species)/spec.waters},
                             {"status",i?"future":"due"},{"wait",0}});
        draft.at("plants").push_back({{"id",id},{"x",at[0]},{"z",at[1]},{"species",spec.species},
            {"alive",true},{"growth",0},{"attackHitPoints",model::cropHealth},{"centerId",center->at("id")},
            {"water",std::move(water)},{"harvestRequested",false}});
        if (auto *today=workforce::dailyRecord(draft)) (*today)["seeds"]=today->at("seeds").get<std::int64_t>()+price;
        workforce::enqueueTask(draft,center->at("id"),"initial",id);
        workforce::publishEvent(draft,{{"type","CropPlaced"},{"commandId",command},{"targetId",id}});
        if (step=="plant") step="hire";
        commitProps(draft,plot);
    } else {
        const auto plan=chooseCenter(game,at);
        if (!plan) return false;
        auto [x,z]=plan->plot.at;
        const auto nextSequence=game.at("sequence").get<std::uint64_t>();
        const auto id="structure-"+std::to_string(next);
        draft.at("structures").push_back({{"id",id},{"created",nextSequence},{"kind","center"},
            {"material","zarzas"},{"gate",false},{"x",x},{"z",z},{"yaw",0},{"culture",plan->culture},
            {"maxHp",model::centerHealth},{"hp",model::centerHealth},{"status","intact"},
            {"villageId",plan->village},{"cost",price},{"collapseRemaining",0}});
        draft.at("sequence")=nextSequence+1;
        workforce::publishEvent(draft,{{"type","PlacementCommitted"},{"kind","center"},{"commandId",command},
            {"targetId",id},{"presentation",{{"x",x},{"z",z}}}});
        if (step=="center") step="plant";
        commitProps(draft,plan->plot);
        install(plan->plot.hull,true);
    }
    game.swap(draft);
    return true;
}
} // namespace wild::campaign
