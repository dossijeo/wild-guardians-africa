#pragma once
#include "../../../src/world/wild-engine/spatial-site.h"
#include <json.hpp>
#include <limits>
#include <set>
#include <iostream>

extern "C" int spatial_body_count();
extern "C" int nav_intent_route_reservation_count();

namespace wild::campaign::test {
template<class Replay> void shieldControl(nlohmann::json scene) {
    using Json=nlohmann::json;
    using namespace wild::spatial;
    Point end{6,0};
    if (stopAtDisc({0,0},{3,1},1,end) || stopAtDisc({0,0},{-1,0},1,end) ||
        stopAtDisc({0,0},{7,0},1,end) || end!=Point{6,0} ||
        !stopAtDisc({0,0},{3,0},1,end) || end!=Point{2,0})
        throw std::runtime_error("Incorrect segment clipping");
    scene["pauses"]=Json::array();
    scene["time"]=scene["elapsed"]=322.875;
    const auto incoming=Json::array({Json{{"species","warthog"},{"hits",2}}});
    scene["nightPlan"]={{"at",323.},{"group",Json::array({"warthog"})},{"done",false},{"actors",incoming}};
    const auto &center=scene.at("structures").front();
    const double x=center.at("x"),z=center.at("z");
    auto cast=[](double x,double z){ return Json{{"action","shield"},{"x",x},{"z",z}}; };
    Json site;
    double contact=0;
    for (int mode:{0,1,2,3}) {
        Replay replay;
        auto initial=scene;
        int request=0;
        auto step=[&](double dt)->Json {
            auto v=replay.send({{"action","advance"},{"requestId",++request},{"seconds",dt}});
            if (v.at("advanceAck").at("inputSecondsConsumed")<=0) throw std::runtime_error("Shield stalled time");
            return v;
        };
        // The last two casts expire during the strike and the approach,
        // respectively. Retain the same seed and spawn as the live cast.
        if (mode>=2) initial["time"]=initial["elapsed"]=303.+(mode==2?contact+.1:.25);
        Json v=replay.start(initial);
        auto activate=[&](const Json &where) {
            auto result=replay.send(where);
            const auto &d=result.at("defense");
            if (result.at("note")!="" || result.at("gesture").at("kind")!="shield" ||
                d.at("cooldown")!=90 || d.at("effects").front().at(3)!=1.95 ||
                d.at("enabled")[0]!=false || d.at("enabled")[3]!=false ||
                replay.send(where).at("note")!="rejected")
                throw std::runtime_error("Invalid shield activation");
            return result;
        };
        if (mode>=2) {
            v=activate(site);
            v=step(.125);
            const Json saved=replay.save();
            Json invalid=saved;
            invalid.at("spells").front()["radius"]=500;
            bool rejected=false;
            try { replay.start(invalid); }
            catch (const std::invalid_argument &e) {
                if (std::string_view(e.what())!="Invalid shield checkpoint") throw;
                rejected=true;
            }
            if (!rejected) throw std::runtime_error("Accepted changed shield radius");
            v=replay.start(saved);
            if (!v.at("gesture").is_null() || v.at("defense").at("cooldown")!=89.875)
                throw std::runtime_error("Lost shield clock on reopen");
        }
        for (int n=0;n<100 && v.at("raid")==false;++n) v=step(.25);
        auto animal=[](const Json &frame)->const Json &{return frame.at("actors").at(0);};
        auto hp=[](const Json &frame){return frame.at("placed").at("structures").at(0).at("hp").get<double>();};
        if (mode<2) {
            v=step(.125);
            const double ax=animal(v).at("x"),az=animal(v).at("z");
            if (replay.send(cast(ax,az)).at("note")!="rejected") throw std::runtime_error("Shield covers a beast");
            if (!mode) {
                const double r=1.9/std::hypot(ax-x,az-z);
                site=cast(x+r*(ax-x),z+r*(az-z));
                v=activate(site);
            } else {
                for (int i=0;i<120 && animal(v).at("status")!="attacking";++i) v=step(.125);
                v=activate(cast(x,z));
            }
        }
        std::set<std::string> attacks;
        double gap=std::numeric_limits<double>::infinity();
        for (int n=0;n<320 && v.at("raid")==true;++n) {
            const Json &a=animal(v);
            const auto elapsed=v.at("elapsed").get<double>()-323.;
            if (a.at("status")=="attacking" && attacks.insert(a.at("attackId")).second && !mode && attacks.size()==1)
                contact=elapsed;
            if (!v.at("defense").at("effects").empty()) {
                const double d=std::hypot(a.at("x").get<double>()-(mode==1?x:site.at("x").get<double>()),
                                          a.at("z").get<double>()-(mode==1?z:site.at("z").get<double>()));
                gap=std::min(gap,d-1.95-1.1);
                if (gap<-.00001) throw std::runtime_error("Animal crossed shield");
            }
            v=step(.125);
        }
        const int expected=mode<2?600:mode==2?580:560;
        std::cout<<"Shield mode="<<mode<<" center="<<hp(v)<<" gap="<<gap<<" swings="<<attacks.size()<<std::endl;
        if (v.at("raid")==true || hp(v)!=expected || attacks.size()!=2 || spatial_body_count())
            throw std::runtime_error("Incorrect shield damage");
        const Json history=replay.save();
        int expired=0,damage=0;
        for (const auto &event:history.at("events")) {
            if (event.at("type")=="StructureHit") ++damage;
            if (event.at("type")=="AnimalLogicalMiss" && event.value("reason","")=="shield-expired") ++expired;
        }
        if (expired!=(mode==2) || damage!=(600-expected)/20)
            throw std::runtime_error("Inconsistent shield hit ledger");
        if (!mode) {
            const double until=v.at("defense").at("cooldown");
            for (double t=until;t>1e-8;t-=.25) v=step(std::min(.25,t));
            if (v.at("defense").at("enabled")[0]!=true || !v.at("defense").at("effects").empty())
                throw std::runtime_error("Shield cooldown did not expire");
            activate(site);
        }
    }
    // A cast can precede route acquisition, and another power can interrupt
    // one of the approaches without releasing anyone else's attack site.
    const auto group=Json::array({"warthog","hyena","buffalo","lion","rhino"});
    auto roster=Json::array();
    for (const auto &kind:group) roster.push_back({{"species",kind},{"hits",1}});
    scene.at("nightPlan").update(Json{{"group",group},{"actors",roster}});
    Replay replay;
    replay.start(scene);
    Json v=replay.send({{"action","advance"},{"seconds",.25}});
    if (v.at("actors").size()!=group.size()) throw std::runtime_error("Incomplete shield wave");
    const auto &beast=v.at("actors").front();
    const double ax=beast.at("x"),az=beast.at("z");
    const double r=1.9/std::hypot(ax-x,az-z);
    const Json attack={{"action","attack"},{"targetId",beast.at("id")}};
    v=replay.send(cast(x+r*(ax-x),z+r*(az-z)));
    if (v.at("note")!="" || replay.send(attack).at("note")!="rejected")
        throw std::runtime_error("Two powers in the shield activation frame");
    replay.send({{"action","advance"},{"seconds",.125}});
    v=replay.send(attack);
    if (v.at("note")!="" || v.at("actors").front().at("magicImpact").at("health")!=56)
        throw std::runtime_error("Guarded approach lost magic impact");
    for (int i=0;i<240 && v.at("raid")==true;++i)
        v=replay.send({{"action","advance"},{"seconds",.125}});
    if (v.at("raid")==true || v.at("placed").at("structures").front().at("hp")!=600 ||
        spatial_body_count() || nav_intent_route_reservation_count())
        throw std::runtime_error("Shield leaked a strike or kept a lease");
    const Json saved=replay.save();
    std::set<std::string> absorbed;
    for (const auto &event:saved.at("events")) {
        const auto &type=event.at("type");
        if (type=="StructureHit") throw std::runtime_error("Shield awarded a structural hit");
        if (type=="AnimalLogicalHit" && event.at("presentation").at("shield").at("radius")==1.95)
            absorbed.insert(event.at("attackId").get<std::string>());
    }
    if (absorbed.size()!=group.size()) throw std::runtime_error("Missing shield contact");
    std::cout<<"Shield mixed wave: "<<absorbed.size()<<" distinct absorbed blows and one magic interruption\n";
}
} // namespace wild::campaign::test
