#include "placement.h"
#include "dawn.h"
#include <map>
#include "dry-placement.h"
#include "entity-state.h"
#include "shift.h"
#include "identity.h"
#include "view.h"
#include "wall-passage.h"
#include "wall-defense.h"
#include "work-routes.h"
#include "../../../src/world/wild-engine/spatial-barrier-draft.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include <limits>
#include <optional>
#include <set>

extern "C" {
int spatial_world_route_cached(float,float,float,float);
float spatial_surface_anywhere(float,float);
int spatial_remove_prop(int,int,int);
int spatial_build_nav(float,int);
int spatial_add_gate_portal(float,float,float,float);
int spatial_select_nav_profile_index(int);
int lazy_selected_context();
int lazy_portal_count();
void lazy_clear_portals();
int lazy_commit_portals();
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
bool roundTrip(Point from,Point to) {
    auto connected=[](Point a,Point b) {
        return spatial_world_route_cached(float(a[0]),float(a[1]),float(b[0]),float(b[1]))>0;
    };
    return connected(from,to) && connected(to,from);
}

void commitProps(Json &draft,const std::vector<spatial::Removal> &remove) {
    for (const auto &p : remove) {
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

// At the last center, spending the seed money is only safe if this very
// footprint leaves a round trip to a surviving crop or undelivered crate.
bool restoresProduction(const Json &game,const Plot &plot,Point entrance) {
    spatial::Foundation proposal{{},{plot.hull},plot.remove};
    if (!proposal.overlay() || !proposal.clear(entrance)) return false;
    return dawn::anyProduce(game,[&](const Json &row) {
        const auto at=location(row);
        return proposal.clear(at) && std::isfinite(proposal.route(entrance,at));
    });
}

std::optional<Candidate> chooseCenter(const Json &game,Point request,bool requireProduce=false) {
    std::optional<Candidate> best;
    for (const auto &v : game.at("villages")) {
        const auto id=v.at("id").get<std::string>();
        const auto culture=v.value("culture",game.at("culture").get<std::string>());
        auto shape=[&](Point p) {
            return Plot(p,terrain::centerFootprint({{"x",p[0]},{"z",p[1]},{"culture",culture}},v,game));
        };
        auto valid=[&](Plot &plot) {
            // An alternative route from another village cannot authorize
            // building over a doorway used by existing or future shifts.
            for (const auto &home:game.at("villages"))
                if (clearance(plot.hull,location(home.contains("entry")?home.at("entry"):home))<=model::workerRadius)
                    return false;
            for (const auto &p : game.at("plants"))
                if (p.at("alive")==true && clearance(plot.hull,location(p))<.4) return false;
            for (const auto &s:game.at("structures"))
                if (s.at("kind")=="wall" && s.at("status")!="ruined" &&
                    spatial::overlaps(plot.hull,walls::physicalSpan(s).hull(.22))) return false;
            return plot.buildable();
        };
        auto plot=shape(request);
        if (!plot.dry()) {
            if (!nearbyDrySite(request,plot.low,plot.high,[&](Point p) {
                auto candidate=shape(p);
                if (!candidate.dry() || !valid(candidate)) return false;
                plot=std::move(candidate);
                return true;
            })) continue;
        } else if (!valid(plot)) continue;
        if (!inLessonRange(game,plot.at)) continue;
        auto entry=location(v.contains("entry")?v.at("entry"):v);
        const auto entrance=servicePoint(plot.at,plot.high[0]-plot.at[0]);
        const auto cost=plot.route(entry,entrance);
        if (!std::isfinite(cost) || (requireProduce && !restoresProduction(game,plot,entrance))) continue;
        if (!best || cost<best->cost || (cost==best->cost && id<best->village))
            best=Candidate{std::move(plot),id,culture,cost};
    }
    return best;
}
} // namespace

void Placement::install(const Polygon &polygon,std::uint64_t center) {
    if (center>std::numeric_limits<int>::max()) throw std::invalid_argument("Invalid center owner");
    const auto n=int(polygon.size());
    auto *target=spatial_polygon_input_ptr(n);
    if (!target) throw std::invalid_argument("Invalid building polygon");
    for (auto point : polygon) { *target++=float(point[0]); *target++=float(point[1]); }
    const auto id=center ? spatial_install_work_center_polygon(n,int(center)) : spatial_add_polygon(n,0);
    if (id<=0) throw std::runtime_error("Building registration failed");
}

// The same physical crossing used for the purchase belongs to the worker
// graph only. Reconstruct it from the posts after loading or editing a gate.
static void syncGates(const Json &game,const Json *repair=nullptr) {
    const auto previous=lazy_selected_context();
    spatial_select_nav_profile_index(1);
    const int old=lazy_portal_count();
    lazy_clear_portals();
    for (const auto &s:game.at("structures")) {
        if (!s.value("gate",false) || (s.at("status")=="ruined" && &s!=repair)) continue;
        const auto [a,b]=walls::Passage(s).crossing();
        spatial_add_gate_portal(float(a[0]),float(a[1]),float(b[0]),float(b[1]));
    }
    if (old || lazy_portal_count()) lazy_commit_portals();
    spatial_select_nav_profile_index(previous);
}

void Placement::prepare(const Json &game) {
    if (ready) return;
    for (const auto &v : game.at("villages")) {
        for (const auto &building : v.at("buildings")) {
            if (building.at("kind")=="Zona común") continue;
            Polygon polygon;
            for (const auto &p : building.at("footprint")) polygon.push_back(location(p));
            install(polygon,0);
        }
    }
    spatial::BarrierDraft barriers;
    std::vector<int> handles;
    auto flush=[&] {
        if (!barriers.empty() && !barriers.commit(handles)) throw std::invalid_argument("Invalid wall layout");
        barriers={};
    };
    for (const auto &s : game.at("structures")) {
        if (s.at("status")=="ruined") continue;
        if (s.at("kind")=="wall") {
            // A save can open several chunks away from a gate. Load its
            // approaches before registering the worker graph connectors.
            if (s.value("gate",false)) neighborhood(location(s));
            if (barriers.full(s.value("gate",false)?3:1)) flush();
            walls::append(barriers,s);
            continue;
        }
        if (s.at("kind")!="center") throw std::invalid_argument("Unsupported obstacle");
        install(terrain::centerFootprint(s,game.at("villages").front(),game),
                numericId(s.at("id").get_ref<const std::string &>()));
    }
    flush();
    if (spatial_build_nav(float(model::workerRadius),1)<=0)
        throw std::runtime_error("Worker navigation unavailable");
    syncGates(game);
    ready=true;
}

terrain::Point centerEntrance(const Json &game,const Json &center) {
    const auto &v=game.at("villages").front();
    const auto hull=terrain::centerFootprint({{"x",0},{"z",0},{"culture",center.at("culture")}},v,game);
    double right=0;
    for (auto p:hull) right=std::max(right,p[0]);
    return servicePoint(location(center),right,center.value("yaw",0.));
}

const Json *servingCenter(const Json &game,double x,double z) {
    return nearestCenter(game,x,z,[&](const Json &candidate) {
        return roundTrip(centerEntrance(game,candidate),{x,z});
    });
}

namespace {
// A shared flood can prove both journeys for a whole field. A miss can
// also mean that the local window was too small, so only trust successes.
void bindFarm(Json &game) {
    std::map<const Json *,std::vector<Json *>> groups;
    auto resolve=[&](Json &row) {
        const auto *center=servingCenter(game,row.at("x"),row.at("z"));
        row["centerId"]=center?center->at("id"):Json(nullptr);
    };
    auto collect=[&](Json &row) {
        const auto *candidate=nearestCenter(game,row.at("x"),row.at("z"));
        // A field switching suppliers may be on a different island.
        // Query it separately so it cannot invalidate the shared proof for
        // all the established plots on this bank.
        if (!candidate) row["centerId"]=nullptr;
        else if (workforce::present(row,"centerId") && row.at("centerId")==candidate->at("id"))
            groups[candidate].push_back(&row);
        else resolve(row);
    };
    for (auto &p:game.at("plants")) if (p.at("alive")==true) collect(p);
    for (auto &crate:game.at("crates"))
        if (!workforce::present(crate,"carrierId") && !workforce::present(crate,"delivered")) collect(crate);

    const auto &structures=game.at("structures");
    const bool gates=std::any_of(structures.begin(),structures.end(),[](const Json &s) {
        return s.value("gate",false) && s.at("status")=="intact";
    });
    for (const auto &[candidate,rows]:groups) {
        // The worker planner also accounts for the swept area of a moving gate.
        if (!gates && rows.size()>=8) {
            std::vector<Point> field;
            field.reserve(rows.size());
            for (const auto *row:rows) field.push_back(location(*row));
            if (spatial::Foundation{}.reachesAll(centerEntrance(game,*candidate),field)) continue;
        }
        for (auto *row:rows) resolve(*row);
    }
}
} // namespace

const dawn::Service farmService{servingCenter,bindFarm};

void Placement::restoreDefenses(const Json &game) {
    const auto &structures=game.at("structures");
    bool hasBarrier=false;
    // A snapshot must never publish a defense for which the new spatial
    // owner has no solid. Register it before restoring any moving bodies.
    std::set<std::uint64_t> ids;
    for (const auto &s:structures) {
        const auto id=numericId(s.at("id").get_ref<const std::string &>());
        if (!ids.insert(id).second || id>=game.at("nextId"))
            throw std::invalid_argument("Conflicting structure identifier");
        const auto state=lifetime::read(s);
        if (state.transition.pending() && !workforce::present(game,"raid"))
            throw std::invalid_argument("Orphaned transition");
        if (s.at("kind")!="wall") continue;
        hasBarrier=true;
        const auto &spec=walls::materialOf(s.at("material"));
        const auto span=walls::physicalSpan(s);
        const bool gate=s.value("gate",false);
        if (s.contains("gateTravel") && (s.at("status")=="ruined" || !walls::movingLeaf(s) || !s.at("gateTravel").is_number_integer() ||
            s.at("gateTravel")<0 || s.at("gateTravel")>spatial::gateTravelMicros))
            throw std::invalid_argument("Invalid gate travel");
        const int maximum=gate?spec.gateHp:spec.hp;
        if ((gate && !walls::Passage(s).fits()) ||
            s.at("cost")!=spec.price || s.at("maxHp")!=maximum ||
            !std::isfinite(span.angle) || !(span.width>=.06-1e-8 && span.width<=model::wallUnit*(gate?spec.gateScale:1.)+1e-8) ||
            !std::isfinite(span.at[0]) || !std::isfinite(span.at[1]) || !map.covers(span.at[0],span.at[1]))
            throw std::invalid_argument("Invalid saved defense");
    }
    if (hasBarrier) prepareMotion(game);
}

void Placement::prepareMotion(const Json &game) {
    if (motionPrepared) return;
    prepare(game);
    // Clearance proofs also sample the ground around the start of the path.
    // A village entrance can lie outside the planting neighborhood.
    for (const auto &v : game.at("villages")) neighborhood(location(v.contains("entry")?v.at("entry"):v));
    for (const auto &s:game.at("structures"))
        if (s.at("kind")=="center" && s.at("status")=="intact") neighborhood(location(s));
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
    // Advancing the narration skips the flight, not the destination.
    // Skipping the tutorial itself is handled above.
    const bool instant=workforce::contains(lesson.at("dismissed"),"basic."+tool+":") &&
        !workforce::contains(lesson.at("guideAfterAuto"),"basic."+tool);
    const auto &v=game.at("villages").front();
    const auto *center=activeCenter(game);
    if ((tool=="center")==bool(center)) return nullptr;
    if (center) for (const auto &p : game.at("plants")) if (p.at("alive")==true) return nullptr;
    prepare(game);
    auto target=[&](Point p) -> Json {
        const double ground=spatial_surface_anywhere(float(p[0]),float(p[1]));
        if (!std::isfinite(ground)) return nullptr;
        Json result={{"kind",center?"tap":"point"},{"target",tool+"-site"},{"minimumScreenHeight",40},
                     {"position",Json::array({p[0],ground+.025,p[1]})}};
        if (instant) result["instant"]=true;
        return result;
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
        if (roundTrip(departure,p)) return target(p);
    }
    return nullptr;
}

// Only exposed stroke tips may seat in a building. The full span still
// blocks movement and must pass all terrain, prop and access checks.
static bool wallFoundation(Plot &plot,spatial::BarrierSpan span,double depth,bool start,bool end) {
    if (!start && !end) return plot.buildable(Plot::Foundation::FollowGround);
    const double tip=std::min(.90,span.width*.45);
    const double a=start?tip:0,b=end?tip:0;
    span.at=span.end((a-b)/span.width);
    span.width-=a+b;
    const auto core=span.hull(depth);
    return plot.buildable(Plot::Foundation::FollowGround,&core);
}

// Recheck the footprint at the end of the gesture. A crop, another build
// or a worker can have entered the opening since the order was issued.
bool rebuildWall(const Json &game,const Json &target) {
    const auto span=walls::physicalSpan(target);
    auto available=[&](const spatial::BarrierSpan &piece,double depth) {
        Plot plot(piece.at,piece.hull(depth));
        if (!plot.dry() || !wallFoundation(plot,piece,depth,!target.value("gate",false),!target.value("gate",false)) || !plot.remove.empty()) return false;
        for (const auto &p:game.at("plants"))
            if (p.at("alive")==true && piece.covers(location(p),depth,.4)) return false;
        for (const auto &w:game.at("workers"))
            if (w.at("status")!="home" && w.at("status")!="gone" && piece.covers(location(w),depth,model::workerRadius)) return false;
        for (const auto &crate:game.at("crates"))
            if (!workforce::present(crate,"carrierId") && !workforce::present(crate,"delivered") &&
                piece.covers(location(crate),depth,.3)) return false;
        return true;
    };
    std::optional<walls::Passage> opening;
    if (target.value("gate",false)) {
        const auto &gate=opening.emplace(target);
        if (!available(span,.22*gate.scale) || !available(gate.posts[0],gate.depths[0]) ||
            !available(gate.posts[1],gate.depths[1])) return false;
    } else if (!available(span,.22)) return false;
    spatial::BarrierDraft barriers;
    walls::append(barriers,target);
    std::vector<int> handles;
    if (!walls::preservesAccess(FarmAccess(game),barriers,{},opening ? &*opening : nullptr) ||
        !barriers.commit(handles)) return false;
    if (target.value("gate",false)) syncGates(game,&target);
    return true;
}

bool Placement::removeWall(workforce::WorkRoutes &routes,Json &game,const std::string &id,const std::string &command) {
    if (!Permissions(game).work() || id.empty() || workforce::contains(game.at("commandIds"),command) ||
        game.at("ledger").at("entries").contains(command)) return false;
    const auto &structures=game.at("structures");
    auto it=std::find_if(structures.begin(),structures.end(),[&](const Json &s){return s.at("id")==id;});
    if (it==structures.end() || it->at("kind")!="wall") return false;
    const auto solid=walls::solidGoal(*it);
    const auto refund=walls::refund(*it);
    Json draft=game;
    auto &buildings=draft.at("structures");
    auto row=buildings.begin()+(it-structures.begin());
    workforce::settleHud(draft,command,refund);
    draft.at("commandIds").push_back(command);
    workforce::loseBlessing(draft,*row,true);
    workforce::publishEvent(draft,{{"type","WallRemoved"},{"targetId",id},{"refund",refund},
        {"presentation",{{"x",row->at("x")},{"z",row->at("z")}}}});
    buildings.erase(row);
    // Opening the graph does not require gate placement or replanning the farm.
    // The barrier owner removes both posts and the leaf in one mutation.
    if (solid.barrier && !spatial::removeDefense(solid.barrier)) return false;
    if (it->value("gate",false)) syncGates(draft);
    routes.releaseJobs(draft,id,true);
    game.swap(draft);
    return true;
}

// The exact local part of the purchase, without a route search, a barrier
// overlay or a draft copy of the campaign. No prop is removed here.
static bool wallSite(const Json &game,const spatial::BarrierSpan &span,Plot &plot,WallIssue &issue,bool start,bool end) {
    const auto &villages=game.at("villages");
    issue.reason=WallIssue::crop;
    if (std::any_of(game.at("plants").begin(),game.at("plants").end(),[&](const Json &p) {
        return p.at("alive")==true && span.covers(location(p),.22,.4);
    })) return false;
    issue.reason=WallIssue::entrance;
    if (std::any_of(villages.begin(),villages.end(),[&](const Json &village) {
        return clearance(plot.hull,location(village.contains("entry")?village.at("entry"):village))<=model::workerRadius;
    })) return false;
    issue.reason=WallIssue::water;
    if (!plot.dry()) return false;
    issue.reason=WallIssue::terrain;
    return wallFoundation(plot,span,.22,start,end);
}

// A short turn against a facade can cover the delivery point even
// when the masonry itself is clear. Use the same worker disk as navigation.
// This is a local warning. A gate that actually preserves access still wins.
static bool blocksDelivery(const Json &game,const spatial::BarrierSpan &span) {
    for (const auto &s:game.at("structures")) {
        if (s.at("kind")!="center" || s.at("status")!="intact") continue;
        if (distance(span.at,location(s))>12.) continue;
        if (clearance(span.hull(.22),centerEntrance(game,s))<model::workerRadius) return true;
    }
    return false;
}

int Placement::previewWall(const Json &game,const WallProbe &probe) {
    const auto &path=probe.path;
    if (path.size()<2 || path.size()>66 || probe.material<0 ||
        size_t(probe.material)>=std::size(model::wallMaterials)) return WallProbe::unavailable;
    if (gesture!=probe.gesture) { checked.clear(); gesture=probe.gesture; }
    const auto budget=workforce::coins(game.at("ledger"))-model::wageFloor;
    const auto price=model::wallMaterials[probe.material].price;
    int total=0;
    for (size_t i=1;i<path.size();++i) {
        const auto a=path[i-1], b=path[i];
        const bool finalEdge=i+1==path.size();
        if (checked.size()<i || checked[i-1].finalEdge!=finalEdge || checked[i-1].from!=a || checked[i-1].to!=b) {
            checked.resize(i-1);
            for (auto v:{a,b}) if (!std::isfinite(v[0]) || !std::isfinite(v[1]) || !map.covers(v[0],v[1]))
                return int(i);
            prepare(game);
            const auto parts=walls::stroke(game,{a[0],a[1]},{b[0],b[1]},i==1,finalEdge);
            int count=int(parts.size());
            for (const auto &span:parts) {
                if (!map.covers(span.at[0],span.at[1])) { count=0; break; }
                neighborhood(span.at);
                Plot plot(span.at,span.hull(.22));
                WallIssue issue;
                if (!wallSite(game,span,plot,issue,i==1 && &span==&parts.front(),finalEdge && &span==&parts.back())) { count=0; break; }
            }
            if (count && std::any_of(parts.begin(),parts.end(),[&](const auto &s){return blocksDelivery(game,s);}))
                count=WallProbe::delivery;
            checked.push_back({a,b,count,finalEdge});
        }
        const int n=checked[i-1].pieces;
        if (!n) return int(i);
        if (n==WallProbe::delivery) return n;
        total+=n;
        if (total>350) return WallProbe::tooLong;
        if (total*price>budget) return WallProbe::budget;
    }
    return 0;
}

bool Placement::buildWall(workforce::WorkRoutes &routes,Json &game,const Json &input,const std::string &command,WallIssue &issue) {
    if (!Permissions(game).work()) { issue.reason=WallIssue::inactive; return false; }
    if (!input.contains("material") || !input.at("material").is_number_integer() ||
        input.at("material")<0 || input.at("material")>=std::size(model::wallMaterials) ||
        workforce::contains(game.at("commandIds"),command) || game.at("ledger").at("entries").contains(command))
        return false;
    const auto &m=model::wallMaterials[input.at("material").get<size_t>()];
    const auto budget=workforce::coins(game.at("ledger"))-model::wageFloor;
    issue.reason=WallIssue::boundary;
    for (const auto *key:{"x","z","startX","startZ"})
        if (!input.contains(key) || !input.at(key).is_number()) return false;
    const Point start{input.at("startX"),input.at("startZ")},end=location(input);
    for (auto p:{start,end}) if (!std::isfinite(p[0]) || !std::isfinite(p[1]) || !map.covers(p[0],p[1])) return false;

    // A stroke is one purchase. Resolve all bends against the same village,
    // then validate passage, budget, collisions and routes once for the chain.
    std::vector<spatial::BarrierSpan> spans;
    issue.reason=WallIssue::overlap;
    auto from=start;
    prepare(game);
    auto extend=[&](Point to,bool last=false) {
        const auto parts=walls::stroke(game,from,to,spans.empty(),last);
        if (parts.empty()) return false;
        from=to;
        for (const auto &part:parts) {
            if (spans.size()>=350) { issue.reason=WallIssue::length; return false; }
            const auto repeated=[&](const auto &s) {
                return std::hypot(s.at[0]-part.at[0],s.at[1]-part.at[1])<.35 &&
                       std::abs(std::sin(s.angle-part.angle))<.18;
            };
            if (std::any_of(spans.begin(),spans.end(),repeated)) return false;
            spans.push_back(part);
        }
        return true;
    };
    if (input.contains("bends")) {
        const auto &bends=input.at("bends");
        if (!bends.is_array() || bends.size()>64) return false;
        for (const auto &p:bends) {
            if (!p.is_array() || p.size()!=2 || !p[0].is_number() || !p[1].is_number()) return false;
            Point to{p[0],p[1]};
            if (!std::isfinite(to[0]) || !std::isfinite(to[1]) || !map.covers(to[0],to[1]) || !extend(to))
                return false;
        }
    }
    if (!extend(end,true)) return false;
    if (spans.empty()) return false;
    const auto price=std::int64_t(spans.size())*m.price;
    if (price>budget) {
        issue={WallIssue::funds,int(price),int(std::max<std::int64_t>(0,budget))};
        return false;
    }
    issue.reason=WallIssue::terrain;
    prepareMotion(game);
    const FarmAccess access(game);

    std::vector<spatial::Removal> remove;
    std::set<std::array<int,3>> seen;
    spatial::BarrierDraft barriers;
    Json pieces=Json::array(),points=Json::array(),ids=Json::array();
    const auto next=game.at("nextId").get<std::uint64_t>();
    const auto sequence=game.at("sequence").get<std::uint64_t>();
    for (auto &span:spans) {
        const auto [x,z]=span.at;
        if (span.width>model::wallUnit+1e-8 || !map.covers(x,z)) return false;
        neighborhood(span.at);
        Plot plot(span.at,span.hull(.22));
        if (!wallSite(game,span,plot,issue,&span==&spans.front(),&span==&spans.back())) return false;
        for (const auto &p:plot.remove)
            if (seen.insert({p.group,p.gx,p.gz}).second) remove.push_back(p);
        barriers.add(span,.22);
        const auto id="structure-"+std::to_string(next+pieces.size());
        ids.push_back(id);
        points.push_back({{"x",x},{"z",z}});
        pieces.push_back({{"kind","wall"},{"material",m.id},{"gate",false},{"baseScaleX",span.width/model::wallUnit},
                          {"x",x},{"z",z},{"yaw",-span.angle},{"maxHp",m.hp},{"hp",m.hp},{"status","intact"},
                          {"cost",m.price},{"transitionMicros",0},{"villageId",access.nearest(span.at).village},{"id",id},
                          {"created",sequence+pieces.size()}});
    }
    if (pieces.empty()) return false;
    const bool gate=walls::closesBoundary(game,pieces) || !walls::preservesAccess(access,barriers,remove);
    // A relocated seam may pull an ordinary piece into an obstacle.
    // Reject that gate candidate and keep searching on the same stroke.
    auto fits=[&](size_t i,const spatial::BarrierSpan &span) {
        neighborhood(span.at);
        Plot plot(span.at,span.hull(.22));
        WallIssue why;
        return wallSite(game,span,plot,why,i==0,i+1==pieces.size());
    };
    if (gate && !walls::openPassage(game,pieces,access,remove,barriers,fits)) {
        issue.reason=std::any_of(spans.begin(),spans.end(),[&](const auto &s){return blocksDelivery(game,s);})
            ? WallIssue::delivery : WallIssue::passage;
        return false;
    }
    if (gate) {
        for (size_t i=0;i<pieces.size();++i) {
            const auto span=walls::physicalSpan(pieces[i]);
            points[i]={{"x",span.at[0]},{"z",span.at[1]}};
        }
    }
    issue.reason=WallIssue::terrain;
    if (pieces.size()>std::numeric_limits<std::uint64_t>::max()-next ||
        pieces.size()>std::numeric_limits<std::uint64_t>::max()-sequence) return false;
    Json draft=game;
    workforce::charge(draft,command,m.price*std::int64_t(pieces.size()));
    std::vector<std::string> replaced;
    auto &buildings=draft.at("structures");
    for (auto it=buildings.begin();it!=buildings.end();) {
        if (it->at("kind")!="wall" || it->at("status")!="ruined") { ++it; continue; }
        auto match=std::find_if(pieces.begin(),pieces.end(),[&](const Json &other) {
            return distance(location(*it),location(other))<.35 &&
                std::abs(std::sin(it->value("yaw",0.)-other.value("yaw",0.)))<.18;
        });
        if (match==pieces.end()) { ++it; continue; }
        replaced.push_back(it->at("id").get<std::string>());
        workforce::publishEvent(draft,{{"type","WallRemoved"},{"targetId",it->at("id")},{"refund",0},
            {"replacedBy",match->at("id")},{"presentation",{{"x",it->at("x")},{"z",it->at("z")}}}});
        it=buildings.erase(it);
    }
    for (auto &piece:pieces) buildings.push_back(std::move(piece));
    draft["nextId"]=next+pieces.size();
    draft["sequence"]=sequence+pieces.size();
    const auto first=ids.front();
    Json presentation=points.front();
    presentation["points"]=std::move(points);
    presentation["targetIds"]=std::move(ids);
    workforce::publishEvent(draft,{{"type","WallChainBuilt"},{"commandId",command},{"material",m.id},
        {"count",pieces.size()},{"gates",int(gate)},{"targetId",first},{"presentation",std::move(presentation)}});
    std::vector<int> handles;
    if (!barriers.commit(handles)) return false;
    commitProps(draft,remove);
    if (gate) syncGates(draft);
    for (const auto &id:replaced) routes.releaseJobs(draft,id,true);
    game.swap(draft);
    return true;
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
    if (!dawn::canPlace(game,plant,price) ||
        ledger.at("entries").contains(command) || workforce::contains(game.at("commandIds"),command)) return false;
    // Keep requests in the active region until the sector streamer can open
    // remote neighborhoods. A missing chunk is never evidence of free space.
    if (!map.covers(at[0],at[1])) return false;
    for (const auto &s : game.at("structures")) {
        if (s.at("status")=="ruined") continue;
        if (s.at("kind")!="wall" && s.at("kind")!="center") return false;
    }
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
        // Straight-line distance cannot certify service across disconnected banks.
        prepareMotion(game);
        const Json *center=servingCenter(game,at[0],at[1]);
        if (!center) return false;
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
        commitProps(draft,plot.remove);
    } else {
        // A replacement may precede the morning payroll. A stranded crop or
        // crate must then fund production after paying the minimum crew.
        const bool payrollDue=!activeCenter(game) && game.at("hiringPaidDay")!=game.at("day");
        const auto reserve=payrollDue?model::wageFloor:0;
        const bool requireProduce=workforce::coins(draft.at("ledger"))-reserve<dawn::cheapestSeed();
        const auto plan=chooseCenter(game,at,requireProduce);
        if (!plan) return false;
        auto [x,z]=plan->plot.at;
        const auto nextSequence=game.at("sequence").get<std::uint64_t>();
        const auto id="structure-"+std::to_string(next);
        draft.at("structures").push_back({{"id",id},{"created",nextSequence},{"kind","center"},
            {"material","zarzas"},{"gate",false},{"x",x},{"z",z},{"yaw",0},{"culture",plan->culture},
            {"maxHp",model::centerHealth},{"hp",model::centerHealth},{"status","intact"},
            {"villageId",plan->village},{"cost",price},{"transitionMicros",0}});
        draft.at("sequence")=nextSequence+1;
        workforce::publishEvent(draft,{{"type","PlacementCommitted"},{"kind","center"},{"commandId",command},
            {"targetId",id},{"presentation",{{"x",x},{"z",z}}}});
        if (step=="center") step="plant";
        commitProps(draft,plan->plot.remove);
        install(plan->plot.hull,next);
    }
    game.swap(draft);
    return true;
}
} // namespace wild::campaign
