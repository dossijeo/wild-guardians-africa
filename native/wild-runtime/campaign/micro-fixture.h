#pragma once
#include "microevents.h"

namespace wild::campaign::micro::fixture {
// No simulation or spatial lease is needed for an unassigned watering job.
inline Json scenario(const Definition &d,int income=100) {
    auto game=Json::parse(R"({
        "day":1,"time":30,"elapsed":30,"rng":953,"sequence":500,"nextId":90,
        "seed":"scenario","slotId":"micro-test","biome":"sabana","pauses":[],"tasks":[],"workers":[],
        "spells":[],"tutorial":{"step":"observe"},"initialPreparation":false,"hiringPaidDay":1,
        "plants":[{"alive":true,"id":"plant-2","centerId":"structure-1","species":"mijo",
                   "x":4,"z":1,"growth":10,"water":[{"at":0,"status":"manual","wait":0},
                   {"at":70,"status":"future","wait":0}]}],
        "structures":[{"id":"structure-3","kind":"wall","material":"empalizada","status":"intact","hp":90}],
        "ledger":{"balance":{"n":"5","d":"1"},"entries":{}}
    })");
    if (d.period==Period::night) game["time"]=workforce::model::calendar::daySeconds+1;
    if (d.habitat==Habitat::wet) game["biome"]="gran-rio";
    if (d.habitat==Habitat::cliffs) game["biome"]="volcanes";
    workforce::dailyRecord(game);
    game["awakenings"]["progress"]=99.;
    auto &m=state(game);
    m["previousIncome"]=income;
    m["idle"]=18*second;
    m["seen"]=d.id!="seeds";
    auto &target=game.at(d.wood?"structures":"plants").front();
    if (d.effect==Effect::water) {
        target["growth"]=70;
        target["water"][1]["status"]="due";
        workforce::enqueueFieldOnce(game,target,"water");
    }
    issue(game,m,d,target);
    return game;
}
inline Json view(const Json &game,bool complete=false,bool contact=false) {
    const auto &t=game.at("wildMicro").at("ticket");
    Json v={{"visible",Json::array({t.at("targetId")})},{"speed",1},{"moving",false},{"blocked",false}};
    if (complete) v["completed"]=t.at("id");
    if (contact) v["contact"]=t.at("id");
    return v;
}
inline Json response(Director &d) {
    Json j={{"cues",Json::array()}};
    d.publish(j);
    return j;
}
} // namespace wild::campaign::micro::fixture
