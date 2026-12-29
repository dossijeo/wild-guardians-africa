#pragma once
#include "view.h"
#include "shift.h"
#include <algorithm>
#include <cmath>
#include <utility>
#include <string>
#include <vector>

namespace wild::campaign::workforce {
enum class ManualHarvestResult { accepted, duplicate, unavailable, immature };

// Roster, positions and clocks stay owned
// by the session. An immature/blessed crop may connect two mature plants.
inline ManualHarvestResult manualHarvest(Json &game, const std::string &command, const std::string &target) {
    const auto &plants=game.at("plants");
    auto mature=[](const Json &p) {
        return p.at("alive")==true && !present(p,"blessing") &&
               p.at("growth").get<double>() >= duration(p.at("species").get<std::string>());
    };
    size_t root=plants.size();
    for (size_t i=0;i<plants.size();++i)
        if (plants[i].at("id")==target && mature(plants[i])) {root=i;break;}
    if (root==plants.size()) return ManualHarvestResult::immature;
    if (command.empty()) return ManualHarvestResult::unavailable;
    if (contains(game.at("commandIds"),command) || game.at("ledger").at("entries").contains(command))
        return ManualHarvestResult::duplicate;
    if (!Permissions(game).work()) return ManualHarvestResult::unavailable;

    std::vector<size_t> group{root};
    std::vector<bool> visited(plants.size(),false);visited[root]=true;
    const auto species=plants[root].at("species").get<std::string>();
    for(size_t i=0;i<group.size();++i) {
        const auto &a=plants[group[i]];
        for(size_t j=0;j<plants.size();++j) {
            const auto &b=plants[j];
            if(visited[j] || b.at("alive")!=true || b.at("species")!=species) continue;
            const double x=a.at("x").get<double>()-b.at("x").get<double>();
            const double z=a.at("z").get<double>()-b.at("z").get<double>();
            if(std::hypot(x,z)<=1.7) {visited[j]=true;group.push_back(j);}
        }
    }
    // Validate the assigned center before queuing any work. A lost
    // center must not leave a task with no possible owner on reload.
    std::vector<std::pair<double,size_t>> order;
    for (size_t i:group) {
        const auto &p=plants[i];
        if (!mature(p)) continue;
        const Json *center=nullptr;
        if (present(p,"centerId")) for (const auto &c:game.at("structures")) {
            if (c.at("kind")=="center" && c.at("status")=="intact" && c.at("id")==p.at("centerId")) {
                center=&c;
                break;
            }
        }
        if (!center) {
            if (i==root) return ManualHarvestResult::unavailable;
            continue;
        }
        order.emplace_back(std::hypot(center->at("x").get<double>()-p.at("x").get<double>(),
                                      center->at("z").get<double>()-p.at("z").get<double>()),i);
    }
    std::sort(order.begin(),order.end(),[&](const auto &a,const auto &b){
        if (a.first!=b.first) return a.first<b.first;
        return plants[a.second].at("id")<plants[b.second].at("id");
    });
    for (const auto &row:order) {
        auto &p=game.at("plants")[row.second];
        p["harvestRequested"]=true;
        enqueueFieldOnce(game,p,"harvest",true);
    }
    publishEvent(game,{{"type","HarvestRequested"},{"targetId",target},{"count",order.size()}});
    game.at("commandIds").push_back(command);
    return ManualHarvestResult::accepted;
}
} // namespace wild::campaign::workforce
