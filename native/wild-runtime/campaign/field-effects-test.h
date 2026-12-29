#pragma once
#include "field-effects.h"
#include "../field-view.h"
#include "../defense-effects.h"
#include <iostream>

namespace wild::campaign::test {
inline void fieldEffects() {
    using Json=nlohmann::json;
    using namespace wild::render;
    const auto check=[](bool pass,const char *label) { if (!pass) throw std::runtime_error(label); };
    const auto ground=[](float,float){return -.5f;};
    int checked=0;
    for (const auto &clip:workforce::model::strides) {
        const std::string name=clip.clip;
        const bool beast=name=="Walking" || name=="Running";
        const char *clock=beast?"motionPhase":name=="carry"?"carryPhase":name=="walk"?"walkPhase":"runPhase";
        for (int k=0;k<clip.count;++k) {
            const auto &m=clip.contacts[k];
            const bool wet=checked%2==1;
            Json actor={{"id",beast?"animal-1":"worker-1"},{"x",1.},{"z",2.},{"heading",.6},
                {"status",name=="Running"?"entering":name=="carry"?"carrying":"walking"},
                {beast?"species":"profile",clip.model}};
            Json game={{"biome","gran-canon"},{"workers",beast?Json::array():Json::array({actor})}};
            presentation::FieldEffects fx;
            auto sample=[&](double now,double phase,double x) {
                game["elapsed"]=now;
                auto &a=beast?actor:game.at("workers").front();
                a[clock]=phase; a["x"]=x;
                Json rows=Json::array();
                if (beast) rows.push_back(actor);
                else rows.push_back(Json::array({"worker-1",clip.model,name,x,2.,.6,phase}));
                Json reply={{"actors",rows}};
                const auto before=game;
                fx.project(reply,game,nullptr,[&](double,double){return wet?.25:0.;});
                check(game==before,"Modified movement state");
                return reply.value("fieldFx",Json::array());
            };
            const double at=m.time+clip.duration;
            check(sample(1.,at-.04,1.).empty(),"Replayed contact on open");
            const auto out=sample(1.10,at+.06,1.25);
            check(out.size()==1 && validFieldEffects(out),"Missing calibrated footstep");
            const auto &f=out[0];
            check(f[0]==(wet?"ripple":"dust") && std::abs(f[3].get<double>()-.06)<1e-10 &&
                  std::abs(f[1].get<double>()-(1.1+std::cos(.6)*m.x+std::sin(.6)*m.z))<1e-10 &&
                  std::abs(f[2].get<double>()-(2-std::sin(.6)*m.x+std::cos(.6)*m.z))<1e-10,
                  "Incorrect world contact point");
            check(sample(1.10,at+.06,1.25)==out,"Duplicated paused footstep");
            check(sample(1.30,at+.20,1.25).size()==1,"Stationary footstep");
            check(sample(1.8,at+.60,1.6).empty(),"Stale contact on jump");
            check(sample(.9,at,1.).empty(),"Stale contact on rewind");
            std::vector<WorldEffect> items;
            appendFieldEffects(out,{},items,ground);
            std::vector<DefenseVertex> vertices;
            buildDefenseGeometry(items,DefenseTerrain{},vertices);
            check(!vertices.empty(),"Missing footprint geometry");
            if (wet) {
                check(vertices.size()==144,"Water ring segments");
                for (const auto &v:vertices)
                    check(std::abs(v.y-.265f)<1e-6f && std::abs(v.a-.48f*std::pow(1-.06/.85,2))<1e-6,
                          "Ripple missed water elevation or fade");
            }
            items.front().age=items.front().duration;
            buildDefenseGeometry(items,DefenseTerrain{},vertices);
            check(vertices.empty(),"Expired footprint");
            ++checked;
        }
    }
    check(checked==65,"Incomplete footstep calibration");
    check(!validFieldEffects(Json::array({{"ripple",1,2,-1,0}})) &&
          !validFieldEffects(Json::array({{"dig",1,2,.8,0}})) &&
          !validFieldEffects(Json::array({{"unknown",1,2,.8,0}})),"Invalid field row accepted");

    // A negative terrain elevation must never turn an absent spout into a
    // stream from the world origin. A genuine spout projects both drops.
    const Json pour=Json::array({{"pour",9,2,.61,0,"worker-1"}});
    std::vector<WorldEffect> stream;
    std::vector<DefenseVertex> drops;
    appendFieldEffects(pour,{},stream,ground);
    buildDefenseGeometry(stream,DefenseTerrain{},drops);
    check(drops.empty(),"Water without worker");
    WorldActor worker;
    worker.id="worker-1"; worker.clip="water"; worker.model="olderFemale";
    worker.load.field=true; worker.x=9; worker.z=1.1f; worker.y=-.475f; worker.time=.7f;
    stream.clear();
    appendFieldEffects(pour,{worker},stream,ground);
    buildDefenseGeometry(stream,DefenseTerrain{},drops);
    check(!drops.empty() && drops.front().x>8.6f && drops.front().y>-.2f,"Missing watering can");

    Json game={{"elapsed",1.},{"biome","sabana"},{"workers",Json::array()}};
    presentation::FieldEffects fx;
    auto repair=[&](const char *name) {
        Json reply={{"actors",Json::array()}};
        Json hit={{"type",name},{"presentation",{{"x",9},{"z",2},{"yaw",.2}}}};
        fx.project(reply,game,Json::array({hit}),[](double,double){return 1.;});
        return reply;
    };
    check(repair("RepairCancelled").size()==1,"Cancelled repair emitted a contact");
    const auto fixed=repair("RepairApplied");
    check(fixed.at("village")[0][0]=="repair" && fixed.at("fieldFx")[0][0]=="dust" &&
          fixed.at("fieldFx")[0][1]==9,"Missing repair dust");
    std::cout<<"Field effects: "<<checked<<" footfalls, both surfaces, pause, skip, repair and expiry\n";
}
} // namespace wild::campaign::test
