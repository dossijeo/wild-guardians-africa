#pragma once
#include "../animal-strike.h"
#include "../world-terrain-state.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

namespace wild::campaign::presentation {
// Only committed AnimalLogicalHit events can start a tail. Repeated reads,
// saves and paused frames merely sample it at the confirmed simulation time.
// The list belongs to a single native session, never to the saved game.
class AnimalStrikes {
    using J = nlohmann::json;
    struct Plan {
        std::string id;
        const strike::Definition *art;
        double x, z, yaw, at;
        bool blocked;
    };
    std::vector<Plan> tails;
    static constexpr size_t limit = 128;
    static const std::string &text(const J &v) { return v.get_ref<const std::string &>(); }

    // Same outward ray and coordinate convention as centers.js. Use the
    // saved contact frame, even when the target has already collapsed.
    static double edge(const J &center, double angle) {
        const auto &hull = terrain::centerGeometry().at(text(center.at("culture"))).at("hull");
        const double local = angle-center.value("yaw", 0.);
        const double dx = std::sin(local), dz = std::cos(local);
        double result = 0;
        for (size_t j=0; j<hull.size(); ++j) {
            const auto &p=hull[j], &q=hull[(j+1)%hull.size()];
            const double x=p[0], z=p[1], ex=q[0].get<double>()-x, ez=q[1].get<double>()-z;
            const double det=dx*ez-dz*ex;
            if (std::abs(det)<1e-10) continue;
            const double t=(x*ez-z*ex)/det, u=(x*dz-z*dx)/det;
            if (t>=0 && u>=-1e-9 && u<=1+1e-9) result=std::max(result,t);
        }
        return result;
    }

    static Plan frame(const std::string &id, const strike::Definition *art, const J &animal,
                      const J &target, bool blocked, double at) {
        const double x=target.at("x"), z=target.at("z");
        const double dx=animal.at("x").get<double>()-x, dz=animal.at("z").get<double>()-z;
        const double angle=std::atan2(dx,dz), distance=std::hypot(dx,dz);
        const auto kind=target.value("kind",std::string{});
        const double radius=kind=="center" ? edge(target,angle) :
            std::min(distance,target.value("radius",kind=="wall" ? 1.2 : 0.));
        return {id,art,x+std::sin(angle)*radius,z+std::cos(angle)*radius,
                animal.value("heading",std::atan2(-dx,-dz))-1.5707963267948966,at,blocked};
    }
    bool known(const std::string &id) const {
        return std::any_of(tails.begin(),tails.end(),[&](const Plan &p){return p.id==id;});
    }
    static const J *targetFor(const J &game, const J &id) {
        for (auto list : {"structures","plants"})
            for (const auto &v : game.at(list))
                if (v.at("id")==id && v.value("alive",true) && v.value("status","intact")=="intact")
                    return &v;
        return nullptr;
    }
  public:
    using Water = float(*)(float,float);
    static float dryRun(float x,float z,float yaw,float reach,Water water) {
        const float span=std::clamp(reach,0.f,8.f);
        if (!water || span<=0) return span;
        const float dx=std::cos(yaw), dz=-std::sin(yaw);
        const float edge=strike::halfWidth(span)+.025f;
        const int steps=1+int(span/.2f);
        for (int i=0;i<=steps;++i) {
            const float d=span*i/steps;
            for (float lateral : {0.f,-edge,edge})
                if (water(x-dx*d-dz*lateral,z-dz*d+dx*lateral)>0)
                    return std::max(0.f,d-.25f);
        }
        return span;
    }
    void publish(J &defense, const J &game, const J &events,Water water=nullptr) {
        const double now=game.at("elapsed");
        tails.erase(std::remove_if(tails.begin(),tails.end(),[&](const Plan &p) {
            return now<p.at || p.art->contact+(now-p.at)>=p.art->duration;
        }),tails.end());
        for (const auto &e : events) {
            if (!e.contains("type") || e.at("type")!="AnimalLogicalHit" || !e.contains("presentation")) continue;
            const auto &p=e.at("presentation");
            const auto *art=strike::find(text(e.at("species")));
            const auto &id=text(e.at("attackId"));
            if (!art || known(id) || p.value("version",0)!=1) continue;
            const double at=p.at("elapsed");
            if (at>now || art->contact+(now-at)>=art->duration) continue;
            const bool blocked=p.contains("shield") && p.at("shield").is_object();
            if (tails.size()==limit) tails.erase(tails.begin());
            tails.push_back(frame(id,art,p.at("animal"),p.at(blocked?"shield":"target"),blocked,at));
        }
        auto emit=[&](const Plan &p, double time) {
            defense["animalStrikes"].push_back(J::array({p.id,std::string(p.art->species),p.x,p.z,p.yaw,time,p.blocked}));
        };
        for (const auto &p : tails) emit(p,p.art->contact+(now-p.at));
        if (!game.contains("raid") || !game.at("raid").is_object()) return;
        size_t count=tails.size();
        for (const auto &a : game.at("raid").at("animals")) {
            if (count==limit) break;
            if (a.at("status")!="attacking" || a.at("hitApplied")==true || a.at("hitsRemaining")<=0) continue;
            const auto *art=strike::find(text(a.at("species")));
            const auto &id=text(a.at("attackId"));
            const double duration=a.at("attackDuration");
            if (!art || known(id) || !(duration>0)) continue;
            const auto *target=targetFor(game,a.at("targetId"));
            if (!target) continue;
            bool blocked=false;
            for (const auto &s : game.at("spells")) {
                if (s.at("kind")!="shield" || s.at("remaining")<=0) continue;
                if ((a.contains("approachShieldId") && a.at("approachShieldId")==s.at("id")) ||
                    std::hypot(s.at("x").get<double>()-target->at("x").get<double>(),
                               s.at("z").get<double>()-target->at("z").get<double>())<=s.at("radius").get<double>()) {
                    target=&s;
                    blocked=true;
                    break;
                }
            }
            const double t=std::clamp(1.-a.at("attackRemaining").get<double>()/duration,0.,1.);
            const auto plan=frame(id,art,a,*target,blocked,now);
            const double age=std::min(art->contact-1e-5,t*art->contact);
            emit(plan,age);
            if ((art->species=="warthog" && age<=.83) || (art->species=="rhino" && age<=.91)) {
                const double dx=plan.x-a.at("x").get<double>(), dz=plan.z-a.at("z").get<double>();
                const float reach=float(dx*std::cos(plan.yaw)-dz*std::sin(plan.yaw));
                defense["animalStrikes"].back().push_back(dryRun(float(plan.x),float(plan.z),
                                                               float(plan.yaw),reach,water));
            }
            ++count;
        }
    }
};
} // namespace wild::campaign::presentation
