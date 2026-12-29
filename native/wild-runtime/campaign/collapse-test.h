#pragma once
#include "native-session.h"
#include "../campaign-physics/frame-reader.h"
#include "raid-entry.h"
#include "placement.h"
#include "work-routes.h"
#include <iostream>

extern "C" int spatial_body_count();
extern "C" int nav_intent_route_reservation_count();

namespace wild::campaign::test {
inline void prepareCollapse(nlohmann::json &game,bool solvent,bool group) {
    using Json=nlohmann::json;
    // Put the first center one point above its structural threshold. All
    // positions, approach times and strikes still come from the engine.
    auto &v=game.at("villages").front();
    auto center=v.at("center");
    center.update({{"id","structure-2"},{"villageId",v.at("id")},{"created",1},{"yaw",0.},
                   {"cost",800},{"hp",127},{"maxHp",600},{"status","intact"},{"transitionMicros",0}});
    game.at("structures").push_back(center);
    game["nextId"]=3;
    game["initialPreparation"]=false;
    game["elapsed"]=game["time"]=322.875;
    game["ledger"]["balance"]["n"]=solvent?"1200":"799";
    auto animals=Json::array({"warthog"});
    if (group) animals={"warthog","hyena","buffalo","lion","rhino"};
    auto incoming=Json::array();
    for (const auto &kind:animals) incoming.push_back({{"species",kind},{"hits",3}});
    game["nightPlan"]={{"at",323.},{"group",animals},{"done",false},{"pressureVersion",1},
        {"pressureFacts",Json::object()},{"actors",incoming},{"waves",Json::array({incoming,incoming})}};
}

// Exercise the exact final 10 ms while bodies still hold physical routes.
// Only the remaining lifetime of the ruined building is shortened here.
inline void occupiedBoundary(nlohmann::json game) {
    prepareCollapse(game,true,true);
    game["time"]=323.;
    game["elapsed"]=0.;
    terrain::World map(terrain::World::Use::Campaign);
    workforce::WorkRoutes routes;
    map.open(game);
    Placement placement(map);
    placement.prepareMotion(game);
    raids::Wave wave;
    std::uint64_t next=1;
    if (!wave.enter(game,false,next)) throw std::runtime_error("Missing test attack");
    auto &center=game.at("structures").front();
    for (int i=0;i<200 && center.at("status")=="intact";++i) wave.advanceMicros(game,125'000,next);
    const auto held=spatial_body_count();
    if (center.at("status")!="collapsing" || held<2 || nav_intent_route_reservation_count()!=held)
        throw std::runtime_error("Missing interrupted routes");
    center["transitionMicros"]=10'000;
    const auto used=wave.advanceMicros(game,125'000,next);
    if (used!=10'000 || center.at("status")!="ruined" || spatial_body_count()!=held ||
        nav_intent_route_reservation_count()!=held) throw std::runtime_error("Lost reservations at ruin");
    for (int i=0;i<160 && !game.at("raid").is_null();++i) wave.advanceMicros(game,125'000,next);
    if (spatial_body_count() || nav_intent_route_reservation_count() || !game.at("raid").is_null())
        throw std::runtime_error("Leaked animals at ruin");
    std::cout << "Center ruin committed with " << held << " occupied routes\n";
}

inline void collapse(nlohmann::json game,bool solvent,bool group) {
    using Json=nlohmann::json;
    prepareCollapse(game,solvent,group);
    auto engine=std::make_unique<NativeSession>("engine",".");
    auto send=[&](const Json &input) {
        const auto packet=engine->submit(input.dump());
        FrameReader frame;
        if (!frame.append(packet.data(),packet.size()) || !frame.ready()) throw std::runtime_error("Bad ruin frame");
        return Json::parse(frame.json());
    };
    send({{"action","start"},{"snapshot",game.dump()},{"musicEvents",1}});
    double start=0,ruin=0,last=322.875;
    int ended=0,defeat=0,admitted=0;
    for (int step=0;step<500;++step) {
        const double seconds=step%2?.17:.125;
        auto frame=send({{"action","advance"},{"requestId",step+1},{"seconds",seconds}});
        const auto &structure=frame.at("placed").at("structures").front();
        const double at=frame.at("elapsed"),used=frame.at("advanceAck").at("inputSecondsConsumed");
        if (!(used>0 && used<=seconds) || std::abs(last+used-at)>1e-8) throw std::runtime_error("Lost collapse time");
        last=at;
        for (const auto &f:frame.at("music").at("facts")) {
            if (f[0]=="RaidEnded") ++ended;
            if (f[0]=="GameOver") ++defeat;
            if (f[0]=="RaidSpawned" || f[0]=="RaidWaveSpawned") ++admitted;
        }
        if (structure.at("status")=="collapsing") {
            if (!start) start=at;
            for (const auto &a:frame.at("actors")) if (a.at("status")!="retreating")
                throw std::runtime_error("Attack survived collapse");
            if (frame.at("center")!=false || at-start>raids::recipe::collapseSeconds+1e-9)
                throw std::runtime_error("Incorrect collapse timing");
        }
        if (!ruin && structure.at("status")=="ruined") {
            ruin=at;
            if (structure.at("hp")!=0 || std::abs(ruin-start-raids::recipe::collapseSeconds)>1e-8)
                throw std::runtime_error("Incorrect ruin boundary");
        }
        if (frame.at("raid")==true) continue;
        if (!start || !ruin || spatial_body_count() || nav_intent_route_reservation_count() || admitted!=1 ||
            ended!=1 || defeat!=int(!solvent) || (solvent?!frame.at("result").is_null():frame.at("result")!="defeat"))
            throw std::runtime_error("Invalid retirement after collapse");
        if (!solvent) {
            const auto idle=send({{"action","advance"},{"seconds",.25},{"requestId",step+2}});
            if (idle.at("elapsed")!=last || !idle.at("music").at("facts").empty() ||
                send({{"action","save"}}).contains("save")) throw std::runtime_error("Defeat repeated");
        } else {
            for (int n=0;n<1200 && frame.at("day")==1;++n) frame=send({{"action","advance"},{"seconds",.25}});
            if (frame.at("day")!=2 || frame.at("time")!=0 || frame.at("hiring")!=false ||
                frame.at("waitingForCenter")!=true) throw std::runtime_error("Hiring before rebuild");
            // The former footprint stays clear when the player leaves at dawn.
            const auto reopen=[&] {
                const auto snapshot=send({{"action","save"}}).at("save").get<std::string>();
                engine.reset();
                engine=std::make_unique<NativeSession>("engine",".");
                return send({{"action","start"},{"snapshot",snapshot},{"musicEvents",1}});
            };
            auto restored=reopen();
            if (restored.at("center")!=false || restored.at("day")!=2 || restored.at("hiring")!=false ||
                restored.at("waitingForCenter")!=true ||
                restored.at("money")!=1200 || restored.at("placed").at("structures").front().at("status")!="ruined")
                throw std::runtime_error("Ruin lost on reopen");
            const Json hire{{"action","hire"},{"crew",{1,1,1,1}}};
            const auto rejected=send(hire);
            if (rejected.at("note")!="rejected" || rejected.at("workers")!=0 || rejected.at("money")!=1200 ||
                !rejected.at("actors").empty() || spatial_body_count())
                throw std::runtime_error("Premature payroll without center");
            const auto held=send({{"action","advance"},{"seconds",.25}});
            if (held.at("time")!=0 || held.at("waitingForCenter")!=true)
                throw std::runtime_error("Premature restart without center");
            const auto rebuilt=send({{"action","recommended"}});
            if (rebuilt.at("center")!=true || rebuilt.at("money")!=400 || rebuilt.at("hiring")!=true ||
                rebuilt.at("waitingForCenter")!=false || !rebuilt.at("actors").empty() || spatial_body_count())
                throw std::runtime_error("Missing payroll after replacement");
            auto waiting=reopen();
            if (waiting.at("hiring")!=true || waiting.at("workers")!=0 || waiting.at("money")!=400 ||
                !waiting.at("actors").empty() || spatial_body_count())
                throw std::runtime_error("Deferred payroll lost on reopen");
            const auto shift=send(hire);
            if (shift.at("workers")!=4 || shift.at("money")!=260 || shift.at("hiring")==true ||
                shift.at("actors").size()!=1 || spatial_body_count()!=1)
                throw std::runtime_error("Could not reopen the village gate");
            auto reloaded=reopen();
            if (reloaded.at("center")!=true || reloaded.at("money")!=260 || reloaded.at("hiring")==true ||
                reloaded.at("workers")!=4 || reloaded.at("actors").size()!=1 || spatial_body_count()!=1)
                throw std::runtime_error("Rebuilt center lost on reopen");
            // No crops to draw workers away from the single gate. Allow a
            // walk to the center and verify admissions throughout the route.
            for (int n=0;n<180 && reloaded.at("actors").size()<4;++n) {
                reloaded=send({{"action","advance"},{"seconds",.25}});
                const auto &actors=reloaded.at("actors");
                if (int(actors.size())!=spatial_body_count()) throw std::runtime_error("Unadmitted worker drawn");
                for (size_t i=0;i<actors.size();++i) for (size_t j=0;j<i;++j) {
                    const auto &a=actors[i],&b=actors[j];
                    if (std::hypot(a[3].get<double>()-b[3].get<double>(),a[4].get<double>()-b[4].get<double>()) <
                        2*workforce::model::workerRadius-1e-6) throw std::runtime_error("Overlapping village exits");
                }
            }
            if (reloaded.at("actors").size()!=4 || reloaded.at("money")!=260)
                throw std::runtime_error("Crew failed to leave after reconstruction");
            std::cout << "Rebuilt crew at " << reloaded.at("time") << '\n';
        }
        std::cout << "Center loss group=" << (group?5:1) << " strike=" << start << " ruin=" << ruin
                  << " exit=" << at << (solvent?" rebuilt":" defeat") << '\n';
        return;
    }
    throw std::runtime_error("Retreat stalled");
}
} // namespace wild::campaign::test
