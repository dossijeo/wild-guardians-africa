#pragma once
#include "placement.h"
#include "hiring.h"
#include "../../../src/world/wild-engine/spatial-site.h"
#include <algorithm>
#include <unordered_map>

namespace wild::campaign {
// A shift keeps its original return address even when founding a village
// changes which entrance will supply a center tomorrow. Build one set of
// two-way reachability queries per entrance from the current assignments.
class FarmAccess {
    using Json=nlohmann::json;
    using Point=spatial::Point;
    static Point at(const Json &p) {return {p.at("x"),p.at("z")};}
  public:
    struct Group {
        std::string village;
        Point entry;
        std::vector<Point> targets;
    };
    std::vector<Group> groups;

    explicit FarmAccess(const Json &game) {
        std::unordered_map<std::string,size_t> villages,centers;
        for (const auto &v:game.at("villages")) {
            const auto &id=v.at("id").get_ref<const std::string &>();
            villages.emplace(id,groups.size());
            groups.push_back({id,at(v.contains("entry")?v.at("entry"):v),{}});
        }
        auto home=[&](const Json &row) {
            return workforce::present(row,"villageId")?
                villages.at(row.at("villageId").get_ref<const std::string &>()):size_t{};
        };
        for (const auto &s:game.at("structures")) {
            if (s.at("kind")!="center") continue;
            const size_t index=home(s);
            centers.emplace(s.at("id").get_ref<const std::string &>(),index);
            if (s.at("status")=="intact") groups[index].targets.push_back(centerEntrance(game,s));
        }
        auto add=[&](const Json &p) {
            if (!workforce::present(p,"centerId")) return;
            auto it=centers.find(p.at("centerId").get_ref<const std::string &>());
            if (it!=centers.end()) groups[it->second].targets.push_back(at(p));
        };
        for (const auto &p:game.at("plants"))
            if (p.at("alive")==true && !workforce::present(p,"blessing")) add(p);
        for (const auto &p:game.at("crates"))
            if (!workforce::present(p,"carrierId") && !workforce::present(p,"delivered")) add(p);
        for (const auto &w:game.at("workers"))
            if (w.at("status")!="gone" && w.at("status")!="home") groups[home(w)].targets.push_back(at(w));
    }

    const Group &nearest(Point p) const {
        return *std::min_element(groups.begin(),groups.end(),[&](const Group &a,const Group &b) {
            return spatial::distance(a.entry,p)<spatial::distance(b.entry,p);
        });
    }
};
} // namespace wild::campaign
