#pragma once
#include "raid-plan.h"
#include "shift.h"

namespace wild::campaign::raids {
// Daytime raids use a different roster policy. The build ranks all legal
// formations with the source balance table in the same order as the game.
inline void planDayAttack(Json &game) {
    auto &plan=game.at("dayPlan");
    if (plan.is_null() || plan.at("done")==true || workforce::present(plan,"group")) return;
    if (game.value("postgame",false) || attraction(game.at("plants"))<recipe::dayMinimum) {
        plan["done"]=true;
        return;
    }
    Draws random{game.at("rng").get<std::uint32_t>()};
    if (random.next()>=recipe::dayChance) plan["done"]=true;
    else {
        const auto &range=recipe::ranges[random.index(int(std::size(recipe::ranges)))];
        Json group=Json::array();
        for (auto p=recipe::formations[range.first+random.index(range.count)];*p;++p)
            group.push_back(recipe::animals[*p-'0'].id);
        plan["group"]=std::move(group);
    }
    game["rng"]=random.state;
}

inline Json selectEvent(const Json &game,Draws &random) {
    if (workforce::present(game,"eventPlan")) return game.at("eventPlan");
    if (random.next()>=.2) return nullptr;

    const bool specific=random.next()<.6;
    std::vector<std::pair<std::string,int>> groups;
    if (specific) {
        // Preserve the order in which species first appeared in the fields.
        for (const auto &plant:game.at("plants")) {
            if (plant.at("alive")!=true || workforce::present(plant,"blessing")) continue;
            const auto &species=plant.at("species").get_ref<const std::string &>();
            auto it=std::find_if(groups.begin(),groups.end(),[&](const auto &g){return g.first==species;});
            if (it==groups.end()) groups.emplace_back(species,1);
            else ++it->second;
        }
        groups.erase(std::remove_if(groups.begin(),groups.end(),[](const auto &g){return g.second<5;}),groups.end());
        if (groups.empty()) return nullptr;
    }
    const bool negative=random.next()<.6;
    const int severity=random.index(3);
    static constexpr const char *loss[]={"frost","plague"},*gain[]={"favorable","fertile","season"};
    static constexpr double intervals[]={.05,.1,.2,.3};
    const char *kind=negative?loss[random.index(specific?2:1)]:gain[random.index(3)];
    Json crop=nullptr;
    if (specific) crop=groups[random.index(int(groups.size()))].first;
    const double lo=intervals[severity],hi=intervals[severity+1];
    return {{"id","agricultural-"+std::to_string(game.at("day").get<int>())},{"kind",kind},{"species",crop},
            {"severity",severity},{"magnitude",hi},{"affectedFraction",negative?lo+random.next()*(hi-lo):1.},
            {"negative",negative},{"applied",false}};
}

inline void startNight(Json &game) {
    if (workforce::present(game,"nightPlan")) return;
    auto night=prepare(game);
    Draws random{night.rng};
    auto event=selectEvent(game,random);
    game["nightPlan"]=std::move(night.plan);
    game["raidPressureMemory"]=std::move(night.memory);
    game["eventPlan"]=std::move(event);
    game["rng"]=random.state;
    workforce::publishEvent(game,{{"type","NightStarted"}});
}
} // namespace wild::campaign::raids
