#pragma once
#include "worker-view.h"
#include "../../../src/world/wild-engine/spatial-stroke.h"

namespace wild::campaign::walls {
using namespace workforce::model;
using Json=nlohmann::json;

inline const WallMaterial &materialOf(const Json &id) {
    for (const auto &m:wallMaterials) if (id==m.id) return m;
    throw std::invalid_argument("Unknown wall material");
}

inline spatial::BarrierSpan physicalSpan(const Json &wall) {
    const double scale=wall.value("gate",false)?materialOf(wall.at("material")).gateScale:1.;
    return {{wall.at("x"),wall.at("z")},-wall.value("yaw",0.),
            wallUnit*wall.value("baseScaleX",1.)*scale,wall.at("status")=="intact" && wall.at("hp")>0};
}

// A fingertip can finish behind the facade. Trim only the buried part
// of the terminal edge before subdivision so its invisible length is not
// charged. Never cut across a bend, a whole building or a committed wall.
inline spatial::Point seatTip(spatial::Point tip,spatial::Point outside) {
    const auto id=spatial::buildingAt(tip);
    const double length=spatial::distance(tip,outside);
    if (!id || length<.15 || spatial::buildingAt(outside)==id) return tip;
    auto at=[&](double d) -> spatial::Point {
        return {tip[0]+(outside[0]-tip[0])*d/length,tip[1]+(outside[1]-tip[1])*d/length};
    };
    double lo=0,hi=std::min(wallUnit,length);
    if (spatial::buildingAt(at(hi))==id) return tip;
    for (int i=0;i<13;++i) {
        const double mid=(lo+hi)*.5;
        if (spatial::buildingAt(at(mid))==id) lo=mid;
        else hi=mid;
    }
    // Keep an already admissible seat and its original subdivision.
    const double piece=length/std::ceil(length/wallUnit);
    if (hi<=std::min(.90,.45*piece)) return tip;
    // A small seat keeps closure and the physical barrier continuous.
    const double inset=std::min(.12,(length-hi)*.3);
    return at(std::max(0.,lo-inset));
}

inline std::vector<spatial::BarrierSpan> stroke(const Json &game,spatial::Point start,spatial::Point end,
                                              bool first,bool last) {
    if (first) start=seatTip(start,end);
    if (last) end=seatTip(end,start);
    std::vector<spatial::BarrierSpan> occupied;
    for (const auto &s:game.at("structures")) {
        if (s.at("kind")!="wall" || (s.at("hp")<=0 && s.at("status")!="collapsing")) continue;
        occupied.push_back(physicalSpan(s));
    }
    return spatial::barrierStroke(start,end,wallUnit,occupied,true);
}
} // namespace wild::campaign::walls
