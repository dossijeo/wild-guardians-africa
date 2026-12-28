#pragma once
#include "entity-state.h"
#include "placement.h"
#include "../../../src/world/wild-engine/spatial-idle-rhythm.h"
#include "../../../src/world/wild-engine/spatial-worker-session.h"

namespace wild::campaign::workforce::leisure {
using simtime::Tick;
inline bool strolling(const Json &w) {
    return present(w,"idleState") && w.at("idleState").at("mode")=="walk";
}
inline Tick clip(const Json &w,model::Action pose) {
    return simtime::ticks(model::library(w.at("profile").get_ref<const std::string &>()).clips[pose].duration);
}
inline void wait(Json &w,std::uint32_t rng,bool watch=false,bool first=false) {
    const auto cycles=first?2:watch?spatial::watchCycles(rng):spatial::restCycles(rng);
    w["idleState"]={{"mode",watch?"watch":"rest"},{"rng",rng},{"elapsedMicros",0},
                    {"remainingMicros",cycles*clip(w,watch?model::alert:model::idle)}};
}
inline void settle(Json &w) {
    wait(w,w.at("idleState").at("rng"));
    w["gateWaiting"]=false;
    w["running"]=false;
}

struct Anchor { std::string id; double x,z,radius; };
inline bool anchor(const Json &game,const Json &w,Anchor &out,const Json *wanted=nullptr) {
    const double x=w.at("x"),z=w.at("z");
    double nearest=3.00001;
    for (const auto &p:game.at("plants")) {
        if (!p.at("alive").get<bool>() || p.at("centerId")!=w.at("centerId") || (wanted && p.at("id")!=*wanted)) continue;
        const double px=p.at("x"),pz=p.at("z"),distance=std::hypot(px-x,pz-z);
        if (distance<nearest) {
            nearest=distance;
            out={p.at("id"),px,pz,3.};
        }
    }
    if (!out.id.empty()) return true;
    for (const auto &s:game.at("structures")) {
        if (s.at("id")!=w.at("centerId") || s.at("status")!="intact" || (wanted && s.at("id")!=*wanted)) continue;
        const auto door=centerEntrance(game,s);
        if (std::hypot(door[0]-x,door[1]-z)>2.00001) return false;
        out={s.at("id"),door[0],door[1],2.};
        return true;
    }
    return false;
}

// A saved stroll names a destination, never a path. Terrain and other
// bodies can veto it, in which case waiting is always a valid outcome.
inline bool destination(const Json &game,const Json &w,Anchor &a) {
    const auto &state=w.at("idleState");
    if (!anchor(game,w,a,&state.at("anchorId"))) return false;
    const double x=state.at("x"),z=state.at("z");
    return std::hypot(x-a.x,z-a.z)<=a.radius+1e-5;
}

inline void validate(const Json &w) {
    if (!present(w,"idleState")) return;
    const auto &s=w.at("idleState");
    const auto &mode=s.at("mode"),&rng=s.at("rng");
    if (w.at("status")!="idle" || present(w,"taskId") || present(w,"crateId") ||
        !rng.is_number_integer() || rng<=0 || rng>UINT32_MAX)
        throw std::invalid_argument("Invalid off-task worker");
    if (mode=="walk") {
        if (s.size()!=5 || !s.at("anchorId").is_string() || !s.at("x").is_number() || !s.at("z").is_number())
            throw std::invalid_argument("Invalid stroll goal");
        return;
    }
    const auto &age=s.at("elapsedMicros"), &left=s.at("remainingMicros");
    if (s.size()!=4 || (mode!="rest" && mode!="watch") || !left.is_number_integer() || !age.is_number_integer() ||
        left<=0 || age<0 || age>simtime::limit || left>simtime::limit)
        throw std::invalid_argument("Invalid leisure clock");
    const auto total=simtime::plus(age,left);
    const auto duration=clip(w,mode=="watch"?model::alert:model::idle);
    if (!duration || total%duration || total/duration<(mode=="watch"?1:2) || total/duration>(mode=="watch"?2:4))
        throw std::invalid_argument("Invalid leisure duration");
}

inline bool tick(const Json &game,Json &w,Tick dt) {
    if (!present(w,"idleState")) {
        const auto who=model::temperament(w.at("personId").get_ref<const std::string &>());
        wait(w,(who^std::uint32_t(simtime::ticks(game.at("elapsed"))))|1u,false,true);
    }
    auto &s=w.at("idleState");
    if (s.at("mode")=="walk") return false;
    lifetime::Remaining timer(s.at("remainingMicros").get<Tick>());
    const auto consumed=timer.limit(dt);
    if (!timer.advance(dt)) {
        s.at("remainingMicros")=timer.micros;
        s.at("elapsedMicros")=simtime::plus(s.at("elapsedMicros"),dt);
        return false;
    }
    auto rng=s.at("rng").get<std::uint32_t>();
    const bool watch=s.at("mode")=="rest";
    Anchor a;
    if (!watch && spatial::wantsStroll(rng) && anchor(game,w,a)) {
        for (int attempt=0;attempt<12;++attempt) {
            const auto [x,z]=spatial::strollPoint(rng,a.x,a.z,a.radius);
            if (std::hypot(x-w.at("x").get<double>(),z-w.at("z").get<double>())<.75) continue;
            if (!spatial::directWalk(w.at("x"),w.at("z"),x,z)) continue;
            s={{"mode","walk"},{"rng",rng},{"anchorId",a.id},{"x",x},{"z",z}};
            return true;
        }
    }
    wait(w,rng,watch);
    // Preserve the tail of a simulation slice at a clip boundary.
    return consumed<dt && tick(game,w,dt-consumed);
}
} // namespace wild::campaign::workforce::leisure
