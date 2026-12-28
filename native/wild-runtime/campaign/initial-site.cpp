#include "initial-site.h"
#include "placement.h"
#include "raid-entry.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include <algorithm>
#include <cmath>
#include <limits>
#include <optional>
#include <set>
#include <tuple>

extern "C" {
float spatial_river_center(float);
float spatial_river_edge(float,int);
int spatial_remove_prop(int,int,int);
int spatial_world_route_cached(float,float,float,float);
int spatial_local_clear(float,float,float,float);
}

namespace wild::campaign {
namespace {
using Json = nlohmann::json;
using spatial::Point;
using spatial::Plot;
constexpr double tau=6.283185307179586;
Point position(const Json &p) { return {p.at("x"),p.at("z")}; }
void move(Json &p,double dx,double dz) {
    p["x"]=p.at("x").get<double>()+dx;
    p["z"]=p.at("z").get<double>()+dz;
}
Plot shape(const Json &unit) {
    spatial::Polygon hull;
    for (const auto &p:unit.at("footprint")) hull.push_back(position(p));
    return {position(unit),std::move(hull)};
}

void layout(Json &game,const Json &source,double x,double z) {
    auto &v=game.at("villages").front();
    const auto [ox,oz]=position(source);
    const bool canyon=game.at("biome")=="gran-canon";
    std::optional<terrain::World> raw;
    if (canyon) {
        // Query the new seed before adding the levelled banks. The authored
        // canyon already supplies the orientation and spacing along the river.
        raw.emplace(terrain::World::Use::Frame);
        raw->open(game);
        x=spatial_river_center(float(z));
    }
    v["x"]=x;
    v["z"]=z;
    auto &units=v["buildings"]=source.at("buildings");
    auto &center=v["center"]=source.at("center");
    move(center,x-ox,z-oz);
    int side=1;
    for (auto &unit:units) {
        double dx=x-ox;
        if (canyon) {
            const auto plot=shape(unit);
            const double halfWidth=std::max(plot.at[0]-plot.low[0],plot.high[0]-plot.at[0]);
            const double halfDepth=std::max(plot.at[1]-plot.low[1],plot.high[1]-plot.at[1]);
            const double row=plot.at[1]+z-oz;
            double edge=side*spatial_river_center(float(row));
            for (double offset=-halfDepth-1;offset<=halfDepth+1;offset+=.5)
                edge=std::max(edge,side*spatial_river_edge(float(row+offset),side)+.9);
            dx=side*(edge+halfWidth+1.25)-plot.at[0];
            side=-side;
        }
        move(unit,dx,z-oz);
        for (auto &p:unit.at("footprint")) move(p,dx,z-oz);
    }
    if (canyon) {
        center["x"]=0.;
        double bank=-std::numeric_limits<double>::infinity();
        for (auto p:terrain::centerFootprint(center,v,game))
            bank=std::max(bank,spatial_river_edge(float(p[1]),1)+3.-p[0]);
        center["x"]=bank;
    }
}

bool reaches(Point a,Point b) {
    return spatial_world_route_cached(float(a[0]),float(a[1]),float(b[0]),float(b[1]))>0;
}

bool probe(Json &game) {
    terrain::World map(terrain::World::Use::Frame);
    map.open(game);
    auto &v=game.at("villages").front();
    const auto &center=v.at("center");
    const auto [cx,cz]=position(center);
    std::set<std::tuple<int,int,int>> removed;
    auto fits=[&](Plot plot,Plot::Foundation foundation=Plot::Foundation::Level) {
        for (int z=map.coordinate(plot.low[1]-4);z<=map.coordinate(plot.high[1]+4);++z)
            for (int x=map.coordinate(plot.low[0]-4);x<=map.coordinate(plot.high[0]+4);++x)
                map.load(x,z);
        if (!plot.dry() || !plot.buildable(foundation)) return false;
        for (auto p:plot.remove) removed.emplace(p.group,p.gx,p.gz);
        return true;
    };
    if (!fits(Plot({cx,cz},terrain::centerFootprint(center,v,game)))) return false;
    for (const auto &unit:v.at("buildings")) {
        // Open gathering areas follow the bank. World::open never flattens
        // these surfaces. Still check water, slope, and non-removable props.
        const bool open=unit.at("kind")=="Zona común";
        if (!fits(shape(unit),open?Plot::Foundation::FollowGround:Plot::Foundation::Level)) return false;
    }
    for (auto [group,x,z]:removed) {
        if (spatial_remove_prop(group,x,z)!=1) throw std::runtime_error("Missing settlement prop");
        game.at("suppressed").push_back("spatial:"+std::to_string(group)+":"+std::to_string(x)+":"+std::to_string(z));
    }
    v["suppress"]=game.at("suppressed");

    // Exercise the real purchase, navigation, and raid planner on a discardable
    // copy. Never publish their ledger, events, IDs, actors or random draws.
    Json trial=game;
    trial.at("tutorial").update({{"step","center"},{"dismissed",Json::array()},{"guideAfterAuto",Json::array()}});
    Placement placement(map);
    placement.prepareMotion(trial);
    for (int z=map.coordinate(cz-24);z<=map.coordinate(cz+24);++z)
        for (int x=map.coordinate(cx-24);x<=map.coordinate(cx+24);++x) map.load(x,z);
    const auto [vx,vz]=position(v);
    Json entry;
    for (int r=0;r<=20 && entry.is_null();r+=2) {
        for (int i=0;i<(r?16:1);++i) {
            double x=vx+r*std::cos(i*tau/16),z=vz+r*std::sin(i*tau/16);
            if (spatial_local_clear(float(x),float(z),float(x),float(z))!=1) continue;
            trial.at("villages").front()["entry"]={{"x",x},{"z",z}};
            if (placement.place(trial,{{"action","recommended"}},"site-probe")) {
                entry=trial.at("villages").front().at("entry");
                break;
            }
        }
    }
    if (entry.is_null()) return false;
    const auto door=centerEntrance(trial,trial.at("structures").front());
    int farm=0;
    for (double dz=-9;dz<=9 && farm<12;dz+=1.5)
        for (double dx=4.5;dx<=15 && farm<12;dx+=1.5) {
            Point p{std::floor((cx+dx)/1.5+.5)*1.5,std::floor((cz+dz)/1.5+.5)*1.5};
            if (Plot(p,{}).plantable() && reaches(door,p) && reaches(p,door)) ++farm;
        }
    if (farm<12 || placement.guide(trial,"plant").is_null()) return false;

    auto night=raids::prepare(trial);
    trial["rng"]=night.rng;
    trial["nightPlan"]=std::move(night.plan);
    trial["time"]=trial.at("nightPlan").at("at");
    raids::Wave wave;
    std::uint64_t nextBody=1;
    if (!wave.enter(trial,false,nextBody)) return false;
    v["entry"]=std::move(entry);
    return true;
}
} // namespace

std::string resolveSite(std::string_view fresh,std::string_view reference,const std::atomic<bool> *cancelled) {
    const auto checkCancelled=[&] {
        if (cancelled && cancelled->load()) throw std::runtime_error("Settlement search cancelled");
    };
    checkCancelled();
    auto initial=Json::parse(fresh);
    const auto design=Json::parse(reference);
    if (initial.at("day")!=1 || initial.at("elapsed")!=0 || !initial.at("initialPreparation").get<bool>() ||
        initial.at("villages").size()!=1 || !initial.at("villages").front().at("buildings").empty() ||
        !initial.at("structures").empty() || !initial.at("workers").empty() || !initial.at("plants").empty() ||
        !initial.at("suppressed").empty() || initial.at("biome")!=design.at("biome") ||
        initial.at("culture")!=design.at("culture") || initial.contains("wildSession"))
        throw std::invalid_argument("Expected a fresh template and matching settlement");
    initial["wildEngineWorldVersion"]=design.at("wildEngineWorldVersion");
    if (initial.at("biome")=="manglares") {
        initial["mangroveNetwork"]=true;
        initial["mangroveSettlementVersion"]=2;
    }
    const bool canyon=initial.at("biome")=="gran-canon";
    // Revisit neither canyon reaches nor the origin. Bound startup work even
    // for a broken asset or a seed with no land in the search area.
    int attempts=0;
    for (int ring=0;attempts<96;++ring) {
        const int count=ring?std::max(24,int(std::ceil(tau*ring))):1;
        for (int angle=0;angle<count && attempts<96;++angle,++attempts) {
            checkCancelled();
            Json game=initial;
            const double a=tau*angle/count;
            layout(game,design.at("villages").front(),60+std::cos(a)*ring*12,
                   canyon?attempts*12-30:std::sin(a)*ring*12);
            if (probe(game)) {
                checkCancelled();
                return game.dump();
            }
        }
    }
    throw std::runtime_error("No reachable settlement for this terrain seed");
}
} // namespace wild::campaign
