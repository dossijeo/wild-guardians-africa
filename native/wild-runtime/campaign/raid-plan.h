#pragma once
#include "campaign-draws.h"
#include "worker-view.h"
#include <numeric>
#include <iterator>
#include <utility>

namespace wild::campaign::raids {
using workforce::Json;
namespace recipe = workforce::model::pressure;
constexpr size_t kinds=std::size(recipe::animals);

inline double attraction(const Json &plants) {
    double value=0;
    for (const auto &p:plants) if (p.at("alive")==true)
        value+=workforce::model::cropSpec(p.at("species")).value;
    return value;
}

struct Row {
    int low,high,crop,structure,areaCap;
    double radius,area;
    int count=0,cap=0;
    double fraction=0;
    double cost() const { return high*crop*area; }
};

inline double factor(const double (&scale)[2],double value) {
    return scale[0]+scale[1]*value/(value+recipe::half);
}

// The balance reference is a forward 90 degree lattice, not a query on
// live crops. Only the number of reachable neighbors matters for the budget.
inline double referenceArea(double radius,int cap) {
    const auto spacing=recipe::referenceSpacing;
    int hits=0;
    for (int z=1;z*spacing<=radius+1e-12 && hits<cap-1;++z)
        for (int x=-z;x<=z && hits<cap-1;++x)
            if (std::hypot(x*spacing,z*spacing)<=radius+1e-12) ++hits;
    return 1+hits*recipe::peripheralWeight;
}

inline int positiveRoll(double n) { return std::max(1,int(std::floor(n+.5))); }

struct Composition {
    std::array<Row,kinds> rows{};
    Json changes=Json::array();
    double budget=0;
    bool raised=false;

    Composition(int target,double pressure,double value,double effective) {
        unsigned unlocked=0;
        for (const auto &tier:recipe::tiers) if (effective>=tier.min && (tier.max<0 || effective<tier.max)) {
            unlocked=tier.unlocked;
            break;
        }
        const int extra=int(recipe::hitPressureSteps*pressure);
        const auto scale=factor(recipe::hits,value);
        const int cap=1+int(6*pressure);
        std::array<size_t,kinds> order;
        std::iota(order.begin(),order.end(),0);
        double total=0;
        for (auto i:order) {
            const auto &a=recipe::animals[i];
            const double radius=a.radius*(1+.3*pressure);
            rows[i]={positiveRoll((a.low+extra)*scale),positiveRoll((a.high+extra)*scale),
                     a.crop+int(1.5*pressure),positiveRoll(a.structure*(1+.5*pressure)*factor(recipe::structure,value)),
                     cap,radius,referenceArea(radius,cap)};
            if (unlocked&(1u<<i)) {
                rows[i].fraction=(i==0 ? 1-pressure : 0.)+pressure*a.share;
                total+=rows[i].fraction;
            }
        }
        if (!(total>0)) throw std::logic_error("No unlocked raid species");
        int left=target;
        for (auto &row:rows) {
            const double amount=row.fraction/total*target;
            row.count=int(amount);
            row.cap=int(std::ceil(amount));
            row.fraction=amount-row.count;
            left-=row.count;
        }
        std::stable_sort(order.begin(),order.end(),[&](size_t a,size_t b){return rows[a].fraction>rows[b].fraction;});
        for (int i=0;i<left;++i) ++rows.at(order.at(i)).count;

        // Reserve room for the full hit range before drawing any individuals.
        double mean=0,maximum=0,minimumCost=0;
        for (const auto &row:rows) {
            mean+=row.count*(row.low+row.high)*.5*row.crop*row.area;
            maximum+=row.count*row.cost();
        }
        budget=std::floor(mean*recipe::qMeanMultiplier*2)*.5;
        std::sort(order.begin(),order.end(),[&](size_t a,size_t b){return rows[a].cost()<rows[b].cost();});
        left=target;
        for (auto i:order) {
            const int count=std::min(left,rows[i].cap);
            left-=count;
            minimumCost+=count*rows[i].cost();
        }
        if (left) throw std::logic_error("Insufficient species quotas");
        if (minimumCost>budget) {
            budget=minimumCost;
            raised=true;
        }
        while (maximum>budget+1e-9) {
            size_t from=0,to=0;
            double reduction=0;
            for (size_t i=0;i<kinds;++i) if (rows[i].count)
                for (size_t j=0;j<kinds;++j) if (rows[j].count<rows[j].cap) {
                    const double saving=rows[i].cost()-rows[j].cost();
                    if (saving>reduction+1e-9) { from=i; to=j; reduction=saving; }
                }
            if (!reduction) throw std::logic_error("Unreachable raid budget");
            --rows[from].count;
            ++rows[to].count;
            maximum-=reduction;
            changes.push_back({{"from",recipe::animals[from].id},{"to",recipe::animals[to].id},{"reduction",reduction}});
        }
    }

    Json envelope() const {
        Json facts=Json::array();
        double low=0,mean=0,high=0,lowStructure=0,meanStructure=0,highStructure=0;
        for (size_t i=0;i<kinds;++i) {
            const auto &r=rows[i];
            const auto average=(r.low+r.high)*.5;
            const auto crops=r.count*r.crop*r.area;
            const auto walls=r.count*r.structure;
            low+=crops*r.low; mean+=crops*average; high+=crops*r.high;
            lowStructure+=walls*r.low; meanStructure+=walls*average; highStructure+=walls*r.high;
            facts.push_back({{"id",recipe::animals[i].id},{"minHits",r.low},{"maxHits",r.high},{"cropDamage",r.crop},
                {"structureDamage",r.structure},{"attackRadius",r.radius},{"areaCap",r.areaCap},{"count",r.count},
                {"area",r.area},{"minProduct",crops*r.low},{"meanProduct",crops*average},{"maxProduct",crops*r.high},
                {"minStructureProduct",walls*r.low},{"meanStructureProduct",walls*average},{"maxStructureProduct",walls*r.high}});
        }
        return {{"rows",facts},{"min",low},{"mean",mean},{"max",high},
            {"structure",{{"min",lowStructure},{"mean",meanStructure},{"max",highStructure},
                {"scope","Alternative all-hits-on-structures envelope, not additive with agricultural damage"}}},
            {"q",budget},{"feasible",budget>=low},{"units","Reference agricultural HP-points; no loss fraction or ledger debit"}};
    }
};

// Assemble a candidate as one value. A rejected deployment, resume or
// second query must not consume any further draws or smooth the same day twice.
struct Night {
    Json plan,memory;
    std::uint32_t rng;
};

inline Night prepare(const Json &game) {
    const int day=game.at("day");
    if (day<1) throw std::invalid_argument("Invalid night");
    const bool peaceful=game.value("postgame",false);
    auto memory=game.value("raidPressureMemory",Json(nullptr));
    Draws random{game.at("rng").get<std::uint32_t>()};
    if (workforce::present(game,"nightPlan")) {
        const auto &prior=game.at("nightPlan");
        if (prior.value("pressureVersion",0)!=1 || prior.at("night")!=day || prior.value("peaceful",false)!=peaceful)
            throw std::invalid_argument("Incompatible night plan");
        if (!peaceful) {
            const auto &facts=prior.at("pressureFacts");
            if (facts.at("candidateVersion")!=recipe::version || facts.at("experimentId")!=recipe::identity ||
                facts.at("experimentSignature")!=recipe::signature) throw std::invalid_argument("Unknown raid recipe");
        }
        return {prior,memory,random.state};
    }
    const double at=workforce::model::calendar::nightStart + random.next()*workforce::model::calendar::nightSpan;
    const auto value=attraction(game.at("plants"));
    Json plan={{"pressureVersion",1},{"night",day},{"at",at},{"attraction",value},{"group",Json::array()},
               {"actors",Json::array()},{"waves",Json::array()},{"done",false}};
    if (peaceful) {
        plan["peaceful"]=true;
        return {std::move(plan),std::move(memory),random.state};
    }
    double ema=value;
    if (!memory.is_null()) {
        const int last=memory.at("lastDay");
        ema=memory.at("ema");
        const double sample=memory.at("sample");
        if (memory.at("version")!=1 || last<1 || last>day || last<day-1 ||
            !std::isfinite(ema) || ema<0 || !std::isfinite(sample) || sample<0)
            throw std::invalid_argument("Nonconsecutive pressure history");
        if (last!=day) ema+=recipe::emaAlpha*(value-ema);
    }
    if (memory.is_null() || memory.at("lastDay")!=day)
        memory={{"version",1},{"lastDay",day},{"sample",value},{"ema",ema}};
    const auto effective=std::max(value,ema);
    const double p=std::clamp(
        recipe::dayWeight*(day-recipe::firstNight)/(recipe::lastNight-recipe::firstNight) +
        recipe::valueWeight*std::log1p(effective/recipe::valueScale)/std::log(recipe::logDenominator),0.,1.);
    const bool intro=day<=int(kinds);
    Json facts={{"night",day},{"observedValue",value},{"capturedValue",memory.at("sample")},
        {"effectiveValue",effective},{"pressure",p},{"areaCap",1+int(6*p)},{"introductory",intro},
        {"candidateVersion",recipe::version},{"experimentId",recipe::identity},{"experimentSignature",recipe::signature},
        {"composition",Json::object()},{"compositionAdjustments",Json::array()},{"qRaisedForRangeSafety",false},
        {"referenceEnvelope",nullptr}};
    auto &waves=plan.at("waves");
    if (intro) {
        const auto &a=recipe::animals[day-1];
        plan["introductory"]=true;
        facts["targetAnimals"]=1;
        facts["budget"]=facts["potential"]=a.low;
        facts["composition"][a.id]=1;
        waves.push_back(Json::array({Json{{"species",a.id},{"hits",a.low}}}));
    } else {
        const int base=std::min(positiveRoll(recipe::baseCount+recipe::countSpan*std::pow(p,recipe::countPower)),
            recipe::introCountStart+recipe::introCountRise*std::min(day-recipe::firstScaledNight,recipe::baseCount+recipe::countSpan));
        const int count=std::min(base,positiveRoll(base*factor(recipe::count,value)));
        const Composition selection(count,p,value,effective);
        facts["targetAnimals"]=count;
        facts["budget"]=selection.budget;
        facts["referenceEnvelope"]=selection.envelope();
        facts["compositionAdjustments"]=selection.changes;
        facts["qRaisedForRangeSafety"]=selection.raised;
        std::array<int,kinds> remaining;
        for (size_t i=0;i<kinds;++i)
            facts["composition"][recipe::animals[i].id]=remaining[i]=selection.rows[i].count;
        double spent=0;
        for (int left=count;left>0;--left) {
            int rank=random.index(left);
            size_t i=0;
            while (rank>=remaining.at(i)) { rank-=remaining[i]; ++i; }
            --remaining[i];
            const auto &row=selection.rows[i];
            const int hits=row.low+random.index(row.high-row.low+1);
            spent+=hits*row.crop*row.area;
            if (waves.empty() || waves.back().size()==recipe::activeWaveLimit) waves.push_back(Json::array());
            waves.back().push_back({{"species",recipe::animals[i].id},{"hits",hits},
                {"damageProfile",{{"cropDamage",row.crop},{"structureDamage",row.structure},{"areaCap",row.areaCap},
                    {"attackRadius",row.radius},{"peripheralWeight",recipe::peripheralWeight}}}});
        }
        if (spent>selection.budget+1e-9) throw std::logic_error("Raid exceeds its budget");
        facts["potential"]=spent;
    }
    plan["actors"]=waves.front();
    for (const auto &actor:waves.front()) plan["group"].push_back(actor.at("species"));
    plan["pressureFacts"]=std::move(facts);
    return {std::move(plan),std::move(memory),random.state};
}
} // namespace wild::campaign::raids
