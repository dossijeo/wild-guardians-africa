#pragma once
#include "../receiver-art.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

namespace wild::campaign::presentation {
// The barrier can disappear and the attacker turn away between publications.
// Latch the receiver frame at commitment, never from a later actor pose.
class ReceiverEffects {
    using J=nlohmann::json;
    struct Contact {
        std::string id;
        const char *kind;
        double x,z,scale,yaw,at;
    };
    struct Ruin { std::string id; double at; };
    static constexpr size_t limit=64;
    std::vector<Contact> contacts;
    std::vector<Ruin> ruins;
    static const std::string &text(const J &v) { return v.get_ref<const std::string &>(); }
    void strike(const J &event,double now) {
        const auto &p=event.at("presentation");
        if (p.value("version",0)!=1) return;
        const bool block=p.contains("shield") && p.at("shield").is_object();
        const auto &v=p.at(block?"shield":"target");
        if (!block && v.value("kind","")!="wall") return;
        const char *kind=block?"receiver-block":receiver::material(v.value("material",""));
        const double at=p.at("elapsed");
        if (!kind || at>now || now-at>=receiver::lifetime(kind)) return;
        const auto &id=text(event.at("attackId"));
        if (std::any_of(contacts.begin(),contacts.end(),[&](const Contact &c){return c.id==id;})) return;

        double x=v.at("x"),z=v.at("z"),scale=1.;
        const auto &a=p.at("animal");
        const double dx=a.at("x").get<double>()-x,dz=a.at("z").get<double>()-z;
        const double angle=std::atan2(dx,dz);
        if (block) {
            // shield-vfx.js: project the authored .86 m contact onto the dome.
            const double r=v.at("radius");
            if (!(r>0)) return;
            scale=r/1.65;
            const double rim=r*std::sqrt(1.-(.86/1.98)*(.86/1.98));
            x+=std::sin(angle)*rim;
            z+=std::cos(angle)*rim;
        } else {
            // material-vfx.js: origin of the chips, after applying the
            // authored (.05,.98,.33) offset to the rotated emitter.
            const double yaw=v.value("yaw",0.),c=std::cos(yaw),s=std::sin(yaw);
            const double u=c*dx-s*dz,w=s*dx+c*dz;
            const double gate=!v.value("gate",false)?1.:v.at("material")=="reforzado"?1.6:
                (v.at("material")=="adobe" || v.at("material")=="piedra")?1.4:1.;
            const double width=1.09*v.value("baseScaleX",1.)*gate,depth=.22*gate;
            if (!(width>0)) return;
            const double factor=std::max(std::abs(u)/width,std::abs(w)/depth);
            x+=factor?dx/factor:s*depth;
            z+=factor?dz/factor:c*depth;
        }
        if (contacts.size()==limit) contacts.erase(contacts.begin());
        contacts.push_back({id,kind,x,z,scale,angle,at});
    }
  public:
    void publish(J &reply,const J &game,const J &events,double collapseSeconds) {
        const double now=game.at("elapsed");
        contacts.erase(std::remove_if(contacts.begin(),contacts.end(),[&](const Contact &c){
            return now<c.at || now-c.at>=receiver::lifetime(c.kind);
        }),contacts.end());
        ruins.erase(std::remove_if(ruins.begin(),ruins.end(),[&](const Ruin &r){
            return now<r.at || now-r.at>=receiver::debrisLife;
        }),ruins.end());
        for (const auto &event:events) {
            const auto &type=event.at("type");
            if (type=="AnimalLogicalHit" && event.contains("presentation")) strike(event,now);
            if (type=="StructureRuined" && event.at("structureKind")=="center") {
                if (ruins.size()==limit) ruins.erase(ruins.begin());
                ruins.push_back({text(event.at("targetId")),event.at("simulationTime")});
            }
        }
        auto &defense=reply.at("defense");
        size_t count=0;
        auto emit=[&](const auto &id,const char *kind,double x,double z,double scale,double age,
                      double duration,double yaw,double roof=0,double depth=0) {
            if (count>=limit) return;
            defense["receiverHits"].push_back(J::array({id,kind,x,z,scale,age,duration,yaw,roof,depth}));
            ++count;
        };
        for (const auto &c:contacts)
            emit(c.id,c.kind,c.x,c.z,c.scale,now-c.at,receiver::lifetime(c.kind),c.yaw);

        // A saved transition owns its precise remaining time. On a cold
        // opening an already ruined site has ash only, no replay of a burst.
        const auto &structures=game.at("structures");
        for (size_t i=0;i<structures.size();++i) {
            const auto &row=structures[i];
            if (row.at("kind")!="center") continue;
            const auto &status=row.at("status");
            const auto &id=text(row.at("id"));
            const char *kind;
            double age=0,duration=collapseSeconds+receiver::debrisLife;
            if (status=="collapsing") {
                age=std::clamp(collapseSeconds-row.at("transitionMicros").get<double>()*1e-6,0.,collapseSeconds);
                const double u=age/collapseSeconds, fall=u*u*(3-2*u);
                reply.at("placed").at("structures").at(i)["descent"]=fall*fall;
                kind="receiver-fall";
            } else if (status=="ruined") {
                auto r=std::find_if(ruins.begin(),ruins.end(),[&](const Ruin &s){return s.id==id;});
                kind=r==ruins.end()?"receiver-ash":"receiver-fall";
                if (r!=ruins.end()) age=collapseSeconds+now-r->at;
            } else {
                const double loss=1.-row.at("hp").get<double>()/row.at("maxHp").get<double>();
                if (loss<=.07) continue;
                kind=loss<.4?"receiver-haze":"receiver-smoke";
                duration=4.8;
                age=std::fmod(now,duration);
            }
            const auto shape=receiver::house(text(row.at("culture")));
            emit(row.at("id"),kind,row.at("x"),row.at("z"),shape.width,age,duration,
                 row.value("yaw",0.),shape.roof,shape.depth);
        }
    }
};
} // namespace wild::campaign::presentation
