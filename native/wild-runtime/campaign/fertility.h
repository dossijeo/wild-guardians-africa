#pragma once
#include "worker-view.h"
#include "shift.h"
#include <algorithm>
#include <cmath>
#include <limits>
#include <map>
#include <set>
#include <unordered_map>

namespace wild::campaign::workforce {
// Voluntary removal and destruction consume the same outstanding charge.
inline void loseBlessing(Json &game,Json &row,bool removed) {
    if (!present(row,"blessing")) return;
    // Crops have species and growth, but no structure kind. Keep the
    // presentation source consistent with WorkRoutes::bless.
    const bool plant=row.contains("species");
    const auto kind=plant?Json("plant"):row.at("kind");
    Json source={{"id",row.at("id")},{"kind",kind},{"x",row.at("x")},{"z",row.at("z")}};
    if (plant) {
        source["species"]=row.at("species");
        source["growth"]=row.at("growth");
    }
    auto &a=game.at("awakenings");
    a["destroyed"]=a.value("destroyed",0)+1;
    publishEvent(game,{{"type",removed?"BlessingRemoved":"BlessingDestroyed"},{"targetId",row.at("id")},
        {"kind",kind},{"blessing",row.at("blessing")},{"removed",removed},
        {"presentation",{{"x",row.at("x")},{"z",row.at("z")},{"elapsed",game.at("elapsed")},{"source",source}}}});
    row.erase("blessing");
}

// Stationary sources. A roster change or a spent/lost charge invalidates the
// index. Store IDs only, so neither planting nor pruning invalidates pointers.
class Fertility {
    using Ids=std::vector<std::string>;
    struct Source {double x,z; std::string id;};
    std::unordered_map<std::string,Ids> nearby;
    size_t plants=0;
    int total=-1,destroyed=-1;
    static int cell(double v) {
        const double index=std::floor(v/(model::blessing.radius+1e-9));
        // Reserve a cell on each side and the increment past the last one.
        if (!(index>std::numeric_limits<int>::min() && index<std::numeric_limits<int>::max()-1))
            throw std::invalid_argument("Invalid fertility coordinate");
        return int(index);
    }
  public:
    static double bonus(size_t count,double fraction) {
        double value=0;
        for (size_t i=0;i<count && value<model::blessing.overlapCap;++i) {
            value+=fraction;
            fraction*=.5;
        }
        return std::min(value,model::blessing.overlapCap);
    }

    void refresh(const Json &game) {
        const auto &p=game.at("plants");
        const auto *a=present(game,"awakenings")?&game.at("awakenings"):nullptr;
        const int active=a && a->value("enabled",true)?a->value("total",0):-1;
        const int lost=a?a->value("destroyed",0):0;
        if (plants==p.size() && total==active && destroyed==lost) return;
        plants=p.size();
        total=active;
        destroyed=lost;
        nearby.clear();
        if (active<=lost) return;
        std::map<std::pair<int,int>,std::vector<Source>> grid;
        for (const auto &s:p) {
            if (s.at("alive")!=true || !present(s,"blessing")) continue;
            const double x=s.at("x"),z=s.at("z");
            grid[{cell(x),cell(z)}].push_back({x,z,s.at("id")});
        }
        if (grid.empty()) return;
        for (const auto &crop:p) {
            if (crop.at("alive")!=true || present(crop,"blessing")) continue;
            Ids ids;
            const double x=crop.at("x"),z=crop.at("z");
            const int cx=cell(x),cz=cell(z);
            for (int i=cx-1;i<=cx+1;++i) for (int j=cz-1;j<=cz+1;++j) {
                const auto it=grid.find({i,j});
                if (it==grid.end()) continue;
                for (const auto &s:it->second)
                    if (std::hypot(s.x-x,s.z-z)<=model::blessing.radius+1e-9) ids.push_back(s.id);
            }
            if (ids.empty()) continue;
            std::sort(ids.begin(),ids.end());
            nearby.emplace(crop.at("id").get_ref<const std::string &>(),std::move(ids));
        }
    }

    const Ids &neighbors(const Json &p) const {
        static const Ids empty;
        if (nearby.empty()) return empty;
        const auto it=nearby.find(p.at("id").get_ref<const std::string &>());
        return it==nearby.end()?empty:it->second;
    }
};
// A source and the harvested bonus must survive the round trip together.
// A delivered or dropped crate may outlive all of its original sources.
inline void checkBlessings(const Json &game) {
    auto reject=[] {throw std::invalid_argument("Invalid awakening checkpoint");};
    const auto *a=present(game,"awakenings")?&game.at("awakenings"):nullptr;
    // Validate before narrowing. Fractions and wrapped counts must not
    // change the identity or number of live sources on import.
    auto count=[&](const char *key) {
        if (!a || (!a->value("enabled",true) && !a->contains(key))) return 0;
        if (!a->contains(key)) reject();
        const auto &n=a->at(key);
        if (!n.is_number_integer() || n.get<double>()<0 || n.get<double>()>std::numeric_limits<int>::max()) reject();
        return n.get<int>();
    };
    const int total=count("total"),lost=count("destroyed");
    if (lost>total || (a && (a->value("progress",0.)<0 ||
        a->value("progress",0.)>model::blessing.maximum))) reject();
    std::set<int> ordinals;
    std::set<std::string> active;
    auto check=[&](const Json &p) {
        const auto &b=p.at("blessing");
        if (b.at("version")!=1 || !b.at("ordinal").is_number_integer() ||
            b.at("ordinal")<1 || b.at("ordinal")>total ||
            !ordinals.insert(b.at("ordinal").get<int>()).second ||
            !b.at("day").is_number_integer() || b.at("day")<1 || b.at("day")>game.at("day") ||
            !b.at("at").is_number() || b.at("at")<0 || b.at("at")>game.at("elapsed")) reject();
    };
    for (const auto &p:game.at("plants")) {
        if (!p.contains("blessing")) continue;
        check(p);
        if (p.at("alive")!=true || present(p,"harvestRequested") || present(p,"multiplyHarvest") ||
            present(p,"multiplyPower") || p.at("attackHitPoints")!=model::blessing.plantHitPoints ||
            !active.insert(p.at("id").get<std::string>()).second) reject();
    }
    for (const auto &p:game.at("structures")) {
        if (!p.contains("blessing")) continue;
        check(p);
        if (p.at("kind")!="wall" || (p.at("status")!="intact" && p.at("status")!="collapsing")) reject();
    }
    if (ordinals.size()!=size_t(total-lost)) reject();
    if (!active.empty()) {
        for (const auto &t:game.at("tasks")) if (active.count(t.at("targetId").get<std::string>())) reject();
        for (const auto &s:game.at("spells"))
            if (present(s,"targetPlantId") && active.count(s.at("targetPlantId").get<std::string>())) reject();
    }
    for (const auto &c:game.at("crates")) {
        if (!c.contains("blessingBonus") && !c.contains("blessingPercent") && !c.contains("blessingSourceIds")) continue;
        const auto &ids=c.at("blessingSourceIds");
        if (!ids.is_array() || ids.empty() || ids.size()>size_t(total)) reject();
        std::set<std::string> unique;
        for (const auto &id:ids) if (!id.is_string() || !unique.insert(id.get<std::string>()).second) reject();
        const auto pct=std::lround(100.*Fertility::bonus(ids.size(),model::blessing.harvest));
        const auto extra=std::int64_t(model::cropSpec(c.at("species")).value)*pct/100;
        if (c.at("blessingPercent")!=pct || c.at("blessingBonus").at("d")!="1" ||
            c.at("blessingBonus").at("n")!=std::to_string(extra)) reject();
    }
}
} // namespace wild::campaign::workforce
