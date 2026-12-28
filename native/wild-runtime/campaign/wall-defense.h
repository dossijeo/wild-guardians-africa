#pragma once
#include "wall-stroke.h"
#include "identity.h"
#include "../world-gate.h"
#include "../../../src/world/wild-engine/spatial-animal-session.h"

namespace wild::campaign::walls {
// Only three authored models have a hinged panel. The masonry
// arches are fixed openings, with the same posts used for routing.
inline int movingLeaf(const Json &wall) {
    if (!wall.value("gate",false)) return 0;
    return gateModel(wall.at("material").get_ref<const std::string &>());
}
inline bool standing(const Json &s) {
    return s.at("kind")=="wall" && s.at("status")=="intact" && s.at("hp")>0;
}

inline int refund(const Json &wall) {
    if (!standing(wall)) return 0;
    const double hp=wall.at("hp"),maximum=wall.at("maxHp");
    const int cost=wall.at("cost");
    // Upward rounding, even a fraction above a whole coin on a converted gate.
    const int whole=int(hp*cost/maximum);
    return std::min(cost,whole+int(std::fma(hp,double(cost),-whole*maximum)>0));
}

inline spatial::SolidGoal solidGoal(const Json &s) {
    const auto span=physicalSpan(s);
    const bool ruined=s.at("status")=="ruined";
    const auto scale=s.value("gate",false)?materialOf(s.at("material")).gateScale:1.;
    const int handle=ruined?0:spatial::solidBarrierAt(span.at[0],span.at[1],span.width*.5,.22*scale,-span.angle,s.value("gate",false));
    if (!ruined && !handle) throw std::logic_error("Missing physical defense");
    const auto material=int(&materialOf(s.at("material"))-wallMaterials)+1;
    return {numericId(s.at("id").get_ref<const std::string &>()),handle,material,
            span.at[0],span.at[1],-span.angle,span.width/wallUnit,s.at("hp"),s.at("maxHp"),int(std::lround(100*scale)),s.at("status")=="collapsing"};
}

struct Defense {
    spatial::BarrierSpan span;
    const Json *row;
};
inline spatial::SolidGoal intercept(const std::vector<Defense> &defenses,spatial::Point origin,
                                    spatial::Point &end,double radius) {
    double first=1;
    const Json *target=nullptr;
    for (const auto &d:defenses) {
        double fraction;
        const double depth=d.row->value("gate",false)?.22*materialOf(d.row->at("material")).gateScale:.22;
        if (d.span.intercept(origin,end,radius,depth,.5,fraction) && fraction<first) {
            first=fraction;
            target=d.row;
        }
    }
    if (!target) return {};
    for (int i=0;i<2;++i) end[i]=origin[i]+first*(end[i]-origin[i]);
    return solidGoal(*target);
}

inline bool contiguous(const spatial::BarrierSpan &a,const spatial::BarrierSpan &b) {
    const spatial::Polygon first{a.end(-1),a.end(1)},second{b.end(-1),b.end(1)};
    if (spatial::overlaps(first,second)) return true;
    for (auto p:first) if (spatial::clearance(second,p)<.10) return true;
    for (auto p:second) if (spatial::clearance(first,p)<.10) return true;
    return false;
}

inline double reduction(const Json &game,const Json &wall) {
    if (!standing(wall) || (workforce::present(game,"awakenings") && !game.at("awakenings").value("enabled",true))) return 0;
    if (workforce::present(wall,"blessing")) return blessing.wallReduction;
    const auto span=physicalSpan(wall);
    for (const auto &other:game.at("structures"))
        if (standing(other) && workforce::present(other,"blessing") && contiguous(span,physicalSpan(other)))
            return blessing.neighborReduction;
    return 0;
}
} // namespace wild::campaign::walls
