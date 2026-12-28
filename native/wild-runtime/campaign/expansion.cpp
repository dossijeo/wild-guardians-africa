#include "expansion.h"
#include "placement.h"
#include "dry-placement.h"
#include "farm-access.h"
#include "shift.h"
#include "view.h"
#include "wall-stroke.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include <algorithm>
#include <limits>
#include <set>
#include <string_view>
#include <tuple>

namespace wild::campaign {
std::optional<std::int64_t> villagePrice(std::size_t ordinal) {
    // Decimal digits of 50 * ratio^(ordinal-2), in thousands. Rounding
    // earlier villages would compound the error. Stop at ledger capacity.
    constexpr std::string_view variant=WILD_VILLAGE_VARIANT;
    constexpr int tenths=variant=="moderate"?14:variant=="proposed"?16:18;
    if (ordinal<2) return {};
    static const auto prices=[] {
        std::vector<std::int64_t> table;
        std::vector<int> digits{0,5};
        constexpr auto max=std::numeric_limits<std::int64_t>::max()/1000;
        for (size_t exponent=0;;++exponent) {
            std::int64_t value=0;
            for (auto i=digits.size();i>exponent;--i) {
                if (value>(max-digits[i-1])/10) return table;
                value=value*10+digits[i-1];
            }
            if (exponent && digits[exponent-1]>=5) ++value;
            if (value>max) return table;
            table.push_back(value*1000);
            int carry=0;
            for (auto &digit:digits) {
                const int product=digit*tenths+carry;
                digit=product%10;
                carry=product/10;
            }
            while (carry) { digits.push_back(carry%10); carry/=10; }
        }
    }();
    if (ordinal-2>=prices.size()) return {};
    return prices[ordinal-2];
}

namespace {
using spatial::Point;
using spatial::Plot;
using spatial::Foundation;
using namespace workforce;
Point location(const Json &p) { return {p.at("x"),p.at("z")}; }
void translate(Json &p,Point delta) {
    const auto at=location(p);
    p["x"]=at[0]+delta[0];
    p["z"]=at[1]+delta[1];
}

// Input supplies a location, never arbitrary collision geometry or prices.
Json layout(const std::string &culture,Json buildings,Point at,std::uint64_t id) {
    for (auto &b:buildings) {
        translate(b,at);
        for (auto &p:b.at("footprint")) translate(p,at);
    }
    return {{"id","village-"+std::to_string(id)},{"culture",culture},
            {"x",at[0]},{"z",at[1]},{"buildings",std::move(buildings)}};
}

bool occupied(const Json &game,const Plot &plot) {
    for (auto &v:game.at("villages"))
        if (spatial::clearance(plot.hull,location(v.at("entry")))<=model::workerRadius) return true;
    for (auto &p:game.at("plants"))
        if (p.at("alive")==true && spatial::clearance(plot.hull,location(p))<.55) return true;
    for (auto &p:game.at("crates"))
        if (!present(p,"delivered") && !present(p,"carrierId") &&
            spatial::clearance(plot.hull,location(p))<.55) return true;
    for (auto &s:game.at("structures")) {
        if (s.at("kind")=="wall") {
            const auto span=walls::physicalSpan(s);
            const double scale=s.value("gate",false)?walls::materialOf(s.at("material")).gateScale:1.;
            if (spatial::overlaps(plot.hull,span.hull(.22*scale))) return true;
        } else if (s.at("kind")=="center" && s.at("status")=="ruined" &&
                   spatial::overlaps(plot.hull,terrain::centerFootprint(s,game.at("villages").front(),game))) return true;
    }
    return false;
}

std::optional<Point> prepareSite(const Json &game,const Json &design,Point request,
                                 terrain::World &map,Foundation &site) {
    std::vector<Plot> shapes;
    Point low{},high{};
    for (const auto &b:design) {
        spatial::Polygon hull;
        for (const auto &p:b.at("footprint")) hull.push_back(location(p));
        if (hull.size()<3) return {};
        const auto &shape=shapes.emplace_back(location(b),std::move(hull));
        if (shapes.size()==1) { low=shape.low; high=shape.high; }
        for (int i=0;i<2;++i) {
            low[i]=std::min(low[i],shape.low[i]);
            high[i]=std::max(high[i],shape.high[i]);
        }
    }
    if (shapes.empty()) return {};
    auto placed=[&](size_t i,Point at) {
        const auto &shape=shapes[i];
        auto hull=shape.hull;
        for (auto &p:hull) { p[0]+=at[0]; p[1]+=at[1]; }
        return Plot({shape.at[0]+at[0],shape.at[1]+at[1]},std::move(hull));
    };
    auto covered=[&](Point p) {
        return map.covers(p[0]+low[0],p[1]+low[1]) && map.covers(p[0]+high[0],p[1]+high[1]);
    };
    if (!covered(request)) return {};
    size_t wet=0;
    while (wet<shapes.size() && placed(wet,request).dry()) ++wet;
    const double margin=4.+(wet==shapes.size()?0:drySearchRadius(low,high));
    for (int z=map.coordinate(request[1]+low[1]-margin);z<=map.coordinate(request[1]+high[1]+margin);++z)
        for (int x=map.coordinate(request[0]+low[0]-margin);x<=map.coordinate(request[0]+high[0]+margin);++x)
            map.load(x,z);
    auto accept=[&](Point p) {
        if (!covered(p)) return false;
        Foundation proposal;
        std::set<std::tuple<int,int,int>> unique;
        for (size_t j=0;j<shapes.size();++j) {
            // Reject a flooded bank at the offending building first. Keep
            // the installed polygon order identical to the saved layout.
            const size_t i=(wet+j)%shapes.size();
            auto plot=placed(i,p);
            if ((wet<shapes.size() && !plot.dry()) || occupied(game,plot)) return false;
            if (!plot.buildable(Plot::Foundation::FollowGround)) return false;
            for (auto prop:plot.remove)
                if (unique.emplace(prop.group,prop.gx,prop.gz).second) proposal.removed.push_back(prop);
        }
        for (size_t i=0;i<shapes.size();++i)
            if (design[i].at("kind")!="Zona común") proposal.polygons.push_back(placed(i,p).hull);
        if (!proposal.overlay()) return false;
        site=std::move(proposal);
        request=p;
        return true;
    };
    if (wet==shapes.size() ? !accept(request) : !nearbyDrySite(request,low,high,accept)) return {};
    return request;
}

bool connect(Json &draft,Foundation &site,bool &served) {
    auto &villages=draft.at("villages");
    auto &added=villages.back();
    const auto origin=location(added);
    std::vector<Point> choices{origin};
    choices.reserve(161);
    for (int r=2;r<=20;r+=2) for (int i=0;i<16;++i) {
        const double a=i*6.283185307179586/16;
        choices.push_back({origin[0]+r*std::cos(a),origin[1]+r*std::sin(a)});
    }
    for (auto &s:draft.at("structures")) {
        if (s.at("kind")!="center" || s.at("status")!="intact") continue;
        const auto service=centerEntrance(draft,s);
        if (!added.contains("entry")) {
            Point entry;
            if (site.firstConnected(service,choices,entry))
                added["entry"]={{"x",entry[0]},{"z",entry[1]}};
        }
        double best=std::numeric_limits<double>::infinity();
        const Json *home=nullptr;
        for (const auto &v:villages) {
            if (!v.contains("entry")) continue;
            const auto cost=site.route(location(v.at("entry")),service);
            if (!std::isfinite(cost)) continue;
            if (cost<best || (cost==best && home && v.at("id")<home->at("id"))) {
                best=cost; home=&v;
            }
        }
        if (!home) return false;
        s["villageId"]=home->at("id");
        if (home==&added) served=true;
    }
    // A new settlement may supply its own future work center. A route
    // across a river to a different settlement is not a prerequisite.
    if (!added.contains("entry")) {
        const auto free=std::find_if(choices.begin(),choices.end(),[&](Point p){return site.clear(p);});
        if (free==choices.end()) return false;
        added["entry"]={{"x",(*free)[0]},{"z",(*free)[1]}};
    }
    const FarmAccess access(draft);
    for (const auto &group:access.groups)
        if (!site.reachesAll(group.entry,group.targets)) return false;
    return true;
}
} // namespace

Json Placement::village(Json &game,const Json &input,const std::string &command) {
    auto &villages=game.at("villages");
    const auto price=villagePrice(villages.size()+1);
    Json result={{"valid",false}};
    if (!price) return result;
    result["cost"]=*price;
    const auto &ledger=game.at("ledger");
    if (!game.value("postgame",false) || !Permissions(game).buildCenter() ||
        input.at("culture")!=game.at("culture") || ledger.at("entries").contains(command) ||
        workforce::contains(game.at("commandIds"),command)) return result;
    const auto at=location(input);
    if (!map.covers(at[0],at[1])) return result;
    const bool preview=input.at("action")=="previewVillage";
    const auto reserve=std::min(workforce::model::terms.young,workforce::model::terms.older);
    result["affordable"]=workforce::coins(ledger)-reserve>=*price;
    if (!preview && (!result.at("affordable").get<bool>() || input.at("action")!="foundVillage")) return result;

    prepareMotion(game);
    neighborhood(at);
    const auto next=game.at("nextId").get<std::uint64_t>();
    if (next>=std::numeric_limits<std::int64_t>::max()) return result;
    const auto &culture=game.at("culture").get_ref<const std::string &>();
    Foundation site;
    const auto &design=terrain::villageDesigns().at(culture);
    const auto chosen=prepareSite(game,design,at,map,site);
    if (!chosen) return result;
    const auto [x,z]=*chosen;
    auto v=layout(culture,design,*chosen,next);
    for (const auto &row:villages) if (row.at("id")==v.at("id")) return result;
    Json draft=game;
    draft.at("villages").push_back(std::move(v));
    bool served=false;
    if (!connect(draft,site,served)) return result;
    const auto pads=terrain::reconstructSettlements(draft);
    const auto prior=terrain::reconstructSettlements(draft,villages.size()).size();
    if (pads.size()<=prior || pads.size()>256) return result;
    for (size_t i=prior;i<pads.size();++i) {
        const auto &p=pads[i];
        site.pads.push_back({float(p.x),float(p.z),float(p.hx),float(p.hz),float(p.falloff)});
    }
    const auto &added=draft.at("villages").back();
    result["site"]=added;
    if (!preview) {
        draft.at("nextId")=next+1;
        workforce::charge(draft,command,*price);
        for (auto p:site.removed)
            draft.at("suppressed").push_back("spatial:"+std::to_string(p.group)+":"+std::to_string(p.gx)+":"+std::to_string(p.gz));
        workforce::publishEvent(draft,{{"type","VillageFounded"},{"targetId",added.at("id")},
            {"culture",added.at("culture")},{"x",x},{"z",z},{"presentation",{{"x",x},{"z",z}}}});
    }
    if (!site.apply(preview)) { result.erase("site"); return result; }
    if (!preview) game.swap(draft);
    result["needsCenter"]=!served;
    result["valid"]=true;
    return result;
}
} // namespace wild::campaign
