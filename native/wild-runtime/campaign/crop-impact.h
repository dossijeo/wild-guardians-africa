#pragma once
#include "entity-state.h"
#include "raid-plan.h"
#include "shield.h"
#include "work-routes.h"
#include "../../../src/world/wild-engine/spatial-site.h"

namespace wild::campaign::raids {
// The maximum pressure envelope applies equally to planned swings and to
// a committed attack loaded from a slot. Reject it before reserving bodies.
inline void checkStrikeProfile(const Json &animal) {
    if (!animal.contains("damageProfile")) return;
    const auto &p=animal.at("damageProfile");
    auto bounded=[&](const char *name,int low,int high) {
        return p.contains(name) && p.at(name).is_number_integer() && p.at(name)>=low && p.at(name)<=high;
    };
    if (!bounded("cropDamage",0,4) || !bounded("structureDamage",0,90) || !bounded("areaCap",1,7) ||
        !p.contains("attackRadius") || !p.at("attackRadius").is_number() ||
        !(p.at("attackRadius")>=0 && p.at("attackRadius")<=3.640001) ||
        (p.contains("peripheralWeight") && p.at("peripheralWeight")!=recipe::peripheralWeight))
        throw std::invalid_argument("Invalid strike profile");
}

inline bool cropsExposed(const Json &raid) {
    return !raid.contains("introCropLimit") || raid.at("introCropsDestroyed")<raid.at("introCropLimit");
}
inline simulation::Durability cropLife(const Json &p) {
    const double hp=workforce::present(p,"blessing") ? workforce::model::blessing.plantHitPoints :
                                                     workforce::model::cropHealth;
    const auto maximum=p.value("attackHitPoints",hp);
    if (!(maximum>0 && std::isfinite(maximum))) throw std::invalid_argument("Invalid crop condition");
    const auto wound=p.value("attackHits",0.)/maximum;
    simulation::Durability life{hp*(1-wound),hp,lifetime::Phase::active,simulation::Remaining{}};
    life.validate(0);
    return life;
}

// Wave owns the swing, its single hit credit and expiry. This function
// changes only reached crops and their outstanding rights and jobs.
inline bool harmCrop(Json &game,workforce::WorkRoutes &routes,Json &p,const Json &animal,double amount,bool direct) {
    using namespace workforce;
    auto &raid=game.at("raid");
    if (p.at("alive")!=true || !cropsExposed(raid) || amount<=0) return false;
    auto life=cropLife(p);
    const auto before=life.maximum-life.health;
    const bool lost=life.damage(amount,0,0);
    p["attackHitPoints"]=life.maximum;
    p["attackHits"]=life.maximum-life.health;
    publishEvent(game,{{"type","CropHit"},{"animalId",animal.at("id")},{"attackId",animal.at("attackId")},
        {"targetId",p.at("id")},{"central",direct},{"damage",p.at("attackHits").get<double>()-before},
        {"hits",p.at("attackHits")},{"destroyed",lost},{"presentation",{{"elapsed",game.at("elapsed")}}}});
    if (!lost) return true;
    if (raid.contains("introCropLimit")) raid["introCropsDestroyed"]=raid.at("introCropsDestroyed").get<int>()+1;
    p["alive"]=false;
    routes.releaseCrop(game,p,true);
    if (auto *today=dailyRecord(game)) {
        (*today)["losses"]=today->at("losses").get<int>()+1;
        (*today)["cropValueLost"]=today->at("cropValueLost").get<std::int64_t>()+model::cropSpec(p.at("species")).value;
    }
    publishEvent(game,{{"type","CropDestroyed"},{"targetId",p.at("id")}});
    loseBlessing(game,p,false);
    return true;
}

inline bool hitCrops(Json &game,workforce::WorkRoutes &routes,const Json &animal,Json &target) {
    using spatial::Point;
    const Point origin{animal.at("x"),animal.at("z")},point{target.at("x"),target.at("z")};
    const auto *barrier=shield::active(game);
    auto clear=[&](Point a,Point b) {
        if (barrier && spatial::clearance({a,b},{barrier->at("x"),barrier->at("z")})<=barrier->at("radius").get<double>())
            return false;
        return spatial::lineOfEffect(a,b,animal.at("radius"));
    };
    const double heading=animal.at("heading"),dx=std::sin(heading),dz=std::cos(heading);
    auto inFront=[&](Point a,Point b,double range) {
        const auto d=spatial::distance(a,b);
        return d<=range+1e-8 && (d<1e-8 || (b[0]-a[0])*dx+(b[1]-a[1])*dz>=d*.70710678-1e-8);
    };
    if (target.at("alive")!=true || !inFront(origin,point,animal.at("radius").get<double>()+.65) ||
        !clear(origin,point)) return false;
    const Json *profile=animal.contains("damageProfile")?&animal.at("damageProfile"):nullptr;
    const auto amount=profile?profile->at("cropDamage").get<int>():1;
    int remaining=profile?profile->at("areaCap").get<int>():1;
    const double radius=profile?profile->at("attackRadius").get<double>():0;
    if (!harmCrop(game,routes,target,animal,amount,true)) return false;
    if (--remaining==0 || !cropsExposed(game.at("raid"))) return true;
    struct Candidate { double distance; Json *row; };
    std::vector<Candidate> nearby;
    for (auto &p:game.at("plants")) {
        if (&p==&target || p.at("alive")!=true) continue;
        const Point to{p.at("x"),p.at("z")};
        if (inFront(point,to,radius)) nearby.push_back({spatial::distance(point,to),&p});
    }
    std::stable_sort(nearby.begin(),nearby.end(),[](auto a,auto b){return a.distance<b.distance;});
    for (auto [distance,p]:nearby) {
        const Point to{p->at("x"),p->at("z")};
        if (clear(origin,to) && clear(point,to) && harmCrop(game,routes,*p,animal,amount*recipe::peripheralWeight,false))
            if (!--remaining || !cropsExposed(game.at("raid"))) break;
    }
    return true;
}
} // namespace wild::campaign::raids
