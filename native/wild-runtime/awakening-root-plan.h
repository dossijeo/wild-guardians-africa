#pragma once
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <memory>
#include <string>
#include <tuple>
#include <vector>

namespace wild::roots {
struct Point {
    std::string id;
    double x,z;
    bool operator==(const Point &other) const {
        return std::tie(id,x,z)==std::tie(other.id,other.x,other.z);
    }
};
struct Plan {
    Point source;
    bool wall=false;
    std::vector<Point> neighbors;
    double clock=0;
    bool samePaths(const Plan &other) const {
        return source==other.source && wall==other.wall && neighbors==other.neighbors;
    }
};
inline bool same(const std::shared_ptr<const Plan> &a,const std::shared_ptr<const Plan> &b) {
    return a==b || (a && b && a->clock==b->clock && a->samePaths(*b));
}

// Both envelopes contain the authoritative living crops. The fifth column
// excludes blessed plants, just as awakeningRootNeighbors does.
inline std::vector<Point> crops(const nlohmann::json &state) {
    const auto &envelope=!state.contains("defense") && state.contains("hud") ? state.at("hud") : state;
    std::vector<Point> result;
    const auto defense=envelope.find("defense");
    if (defense==envelope.end() || !defense->contains("crops")) return result;
    const auto &rows=defense->at("crops");
    if (!rows.is_array()) return result;
    for (const auto &row:rows) {
        if (!row.is_array() || row.size()!=5 || !row[0].is_string() || !row[1].is_number() ||
            !row[2].is_number() || row[4]!=true) continue;
        const auto &id=row[0].get_ref<const std::string &>();
        double x=row[1],z=row[2];
        if (!id.empty() && std::isfinite(x) && std::isfinite(z)) result.push_back({id,x,z});
    }
    return result;
}

inline std::shared_ptr<const Plan> plan(const nlohmann::json &row,const std::vector<Point> &plants,double now) {
    auto p=std::make_shared<Plan>();
    p->source={row[6].get<std::string>(),row[1].get<double>(),row[2].get<double>()};
    p->wall=row[7]==0;
    p->clock=now;
    if (p->wall) return p;
    auto distance=[&](const Point &v) {
        const double x=v.x-p->source.x,z=v.z-p->source.z;
        return x*x+z*z;
    };
    auto &list=p->neighbors;
    constexpr double radius=2.05+1e-9;
    for (const auto &v:plants) {
        const auto d=distance(v);
        if (d>radius*radius || d<=1e-12 || v.id==p->source.id) continue;
        auto at=std::lower_bound(list.begin(),list.end(),v,[&](const Point &a,const Point &b) {
            double da=distance(a);
            return da==d ? a.id<b.id : da<d;
        });
        if (list.size()<6 || at!=list.end()) {
            list.insert(at,v);
            if (list.size()>6) list.pop_back();
        }
    }
    return p;
}
} // namespace wild::roots
