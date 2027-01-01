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

inline std::vector<spatial::BarrierSpan> stroke(const Json &game,spatial::Point start,spatial::Point end) {
    std::vector<spatial::BarrierSpan> occupied;
    for (const auto &s:game.at("structures")) {
        if (s.at("kind")!="wall" || (s.at("hp")<=0 && s.at("status")!="collapsing")) continue;
        occupied.push_back(physicalSpan(s));
    }
    return spatial::barrierStroke(start,end,wallUnit,occupied,true);
}
} // namespace wild::campaign::walls
