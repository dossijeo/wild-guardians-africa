#include "expansion.h"
#include "placement.h"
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
Json layout(const Json &first,Point at,std::uint64_t id) {
    const auto from=location(first);
    const Point delta{at[0]-from[0],at[1]-from[1]};
    auto buildings=first.at("buildings");
    for (auto &b:buildings) {
        translate(b,delta);
        for (auto &p:b.at("footprint")) translate(p,delta);
    }
    return {{"id","village-"+std::to_string(id)},{"culture",first.at("culture")},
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

bool prepareSite(const Json &game,const Json &v,terrain::World &map,Foundation &site) {
    std::set<std::tuple<int,int,int>> unique;
    for (auto &b:v.at("buildings")) {
        spatial::Polygon hull;
        for (auto &p:b.at("footprint")) hull.push_back(location(p));
        Plot plot(location(b),std::move(hull));
        if (plot.hull.size()<3 || !map.covers(plot.low[0],plot.low[1]) ||
            !map.covers(plot.high[0],plot.high[1]) || occupied(game,plot)) return false;
        for (int z=map.coordinate(plot.low[1]-4);z<=map.coordinate(plot.high[1]+4);++z)
            for (int x=map.coordinate(plot.low[0]-4);x<=map.coordinate(plot.high[0]+4);++x)
                map.load(x,z);
        if (!plot.dry() || !plot.buildable(Plot::Foundation::FollowGround)) return false;
        for (auto p:plot.remove)
            if (unique.emplace(p.group,p.gx,p.gz).second) site.removed.push_back(p);
        if (b.at("kind")!="Zona común") site.polygons.push_back(std::move(plot.hull));
    }
    return site.overlay();
}

bool connect(Json &draft,Foundation &site) {
    auto &villages=draft.at("villages");
    auto &added=villages.back();
    const auto origin=location(added);
    bool reachable=false;
    for (auto &s:draft.at("structures")) {
        if (s.at("kind")!="center" || s.at("status")!="intact") continue;
        const auto service=centerEntrance(draft,s);
        if (!added.contains("entry")) {
            for (int r=0;r<=20 && !added.contains("entry");r+=2) {
                for (int i=0;i<(r?16:1);++i) {
                    const double a=i*6.283185307179586/16;
                    const Point p{origin[0]+r*std::cos(a),origin[1]+r*std::sin(a)};
                    if (!site.clear(p) || !std::isfinite(site.route(p,service))) continue;
                    added["entry"]={{"x",p[0]},{"z",p[1]}};
                    break;
                }
            }
        }
        double best=std::numeric_limits<double>::infinity();
        const Json *home=nullptr;
        for (const auto &v:villages) {
            if (!v.contains("entry")) continue;
            const auto cost=site.route(location(v.at("entry")),service);
            if (!std::isfinite(cost)) continue;
            if (&v==&added) reachable=true;
            if (cost<best || (cost==best && home && v.at("id")<home->at("id"))) {
                best=cost; home=&v;
            }
        }
        if (!home) return false;
        s["villageId"]=home->at("id");
        std::vector<Point> crops;
        for (const auto &crop:draft.at("plants"))
            if (crop.at("alive")==true && crop.at("centerId")==s.at("id")) crops.push_back(location(crop));
        if (!site.reachesAll(service,crops)) return false;
    }
    return reachable;
}
} // namespace

Json Placement::village(Json &game,const Json &input,const std::string &command) {
    auto &villages=game.at("villages");
    const auto price=villagePrice(villages.size()+1);
    Json result={{"valid",false}};
    if (!price) return result;
    result["cost"]=*price;
    const auto &ledger=game.at("ledger");
    if (!game.value("postgame",false) || !Permissions(game).work() ||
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
    auto v=layout(villages.front(),at,next);
    for (const auto &row:villages) if (row.at("id")==v.at("id")) return result;
    Foundation site;
    if (!prepareSite(game,v,map,site)) return result;
    Json draft=game;
    draft.at("villages").push_back(std::move(v));
    if (!connect(draft,site)) return result;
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
            {"culture",added.at("culture")},{"x",at[0]},{"z",at[1]},{"presentation",{{"x",at[0]},{"z",at[1]}}}});
    }
    if (!site.apply(preview)) { result.erase("site"); return result; }
    if (!preview) game.swap(draft);
    result["valid"]=true;
    return result;
}
} // namespace wild::campaign
