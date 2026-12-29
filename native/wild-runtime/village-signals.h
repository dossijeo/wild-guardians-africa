#pragma once
#include "village-bonds.h"
#include "village-emotions.h"
#include <json.hpp>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <string>

namespace wild::social {
// One instance per NativeSession::State. Only the latest poses survive
// readbacks. Bonds, moods and exchanges never enter a campaign checkpoint.
class VillageSignals {
    using Json=nlohmann::json;
    struct Pair {
        std::string from,to;
        double at=0, affinity=0;
        bool acknowledged=false;
    };
    struct Candidate {
        const std::string *id, *person;
        double x,z,sx,sz,social,initiative;
    };
    struct Motion {
        Emotions emotions;
        double previous=-1, next=-1;
        Pair pair;
        double blessingUntil=-1;
    } m;
    Bonds bonds;
    Json latest=Json::object();

    static const Json &field(const Json &v,const char *name) {
        static const Json absent;
        auto it=v.find(name);
        return it==v.end()?absent:*it;
    }
    static bool active(const Json &v) {
        if (v.is_null()) return false;
        if (v.is_boolean()) return v.get<bool>();
        if (v.is_number()) return v.get<double>()!=0;
        if (v.is_string()) return !v.get_ref<const std::string &>().empty();
        return true;
    }
    static double number(const Json &v) {return v.is_number()?v.get<double>():0;}
    static double seconds(const Json &s,const char *micros,const char *legacy) {
        const auto &v=field(s,micros);
        return v.is_number()?v.get<double>()/1000000.:number(field(s,legacy));
    }
    static bool interrupted(const Json &reply) {
        for (const auto &row:field(reply,"village")) {
            const auto &kind=row.at(0);
            if (kind=="arrival" || kind=="repair" || kind=="bless") return true;
        }
        return false;
    }
    static void rest(Json &out,const std::string &id,double now,double age,double left,std::uint32_t t) {
        if (!(age>0 && left>0)) return;
        const double f=std::min({1.,age/.52,left/.42}), weight=f*f*(3-2*f);
        const double curious=((t>>8)&255)/255., energy=(t>>16)/255.,phase=(t&255)/255.;
        const double breath=now*(1.23+.89*energy)+phase*6.283185;
        out["rests"][id]=Json::array({weight*(.046+.084*curious)*std::sin(.56*breath+phase*4),
                                      weight*(.029+.031*energy)*std::sin(breath)});
    }
    void choose(const Candidate *rows,unsigned n,double now) {
        m.next=now+.75;
        double best=-std::numeric_limits<double>::infinity();
        for(unsigned i=0;i<n;++i) for(unsigned j=i+1;j<n;++j) {
            const auto &a=rows[i], &b=rows[j];
            const double x=b.x-a.x,z=b.z-a.z,d=std::hypot(x,z);
            if (d<.85 || d>3.6 || std::min(x*a.sx+z*a.sz,-x*b.sx-z*b.sz)<.35*d) continue;
            const double affinity=bonds.get(*a.person,*b.person);
            const double score=a.initiative+b.initiative-.34*d+.78*affinity;
            if (score<=best) continue;
            best=score;
            const bool reverse=b.initiative>a.initiative;
            m.pair={reverse?*b.id:*a.id,reverse?*a.id:*b.id,now,affinity,false};
            m.next=now+8+d+3*(2-a.social-b.social);
        }
    }

    template<class Temperament>
    void observe(const Json &state,const Json &events,const Json &gesture,const Json &reply,Temperament traits) {
        latest.clear();
        const double now=state.at("elapsed");
        if (m.previous>=0 && (now<m.previous || now-m.previous>.25)) m=Motion{};
        bonds.observe(state);
        m.emotions.update(state,events,bonds,latest);
        m.previous=now;
        if (m.next<0) m.next=now+2;
        const bool raid=active(field(state,"raid"));
        const bool quiet=!raid && !active(field(state,"result")) && !active(gesture) && field(state,"pauses").empty();
        if (!quiet || now-m.pair.at>=2.1) m.pair={};
        const bool picking=quiet && now>=m.next;
        unsigned n=0;
        std::array<Candidate,12> rows;
        const std::string *first=nullptr,*second=nullptr;
        for(const auto &w:state.at("workers")) {
            const auto &id=w.at("id").get_ref<const std::string &>();
            const auto &status=w.at("status").get_ref<const std::string &>();
            const bool idle=status=="idle" || status=="waiting";
            const bool hurt=active(field(w,"incapacitated"));
            if(!quiet || !idle || hurt || active(field(w,"taskId")) || active(field(w,"crateId")) ||
               active(field(w,"injury")) || active(field(w,"recovery")) || active(field(w,"recoveryExitRemaining")) ||
               active(field(w,"fallRemaining")) || active(field(w,"gateWaiting"))) continue;
            const auto &s=field(w,"idleState");
            if (!s.is_null() && field(s,"mode")!="rest") continue;
            const auto &who=field(w,"personId");
            const auto &person=who.is_string()?who.get_ref<const std::string &>():id;
            const auto t=traits(person);
            const double left=seconds(s,"remainingMicros","remaining");
            rest(latest,id,now,seconds(s,"elapsedMicros","elapsed"),left,t);
            if (!m.pair.from.empty()) {
                if(id==m.pair.from) first=&person;
                if(id==m.pair.to) second=&person;
            } else if (picking && n<rows.size() && left>=2.1) {
                const double heading=number(field(w,"heading")),social=(t&255)/255.;
                rows[n++]={&id,&person,w.at("x"),w.at("z"),std::sin(heading),std::cos(heading),
                           social,social+.19*std::sin(.39*now+(t>>8)*.03)};
            }
        }
        if (!first || !second) m.pair={};
        if (picking) choose(rows.data(),n,now);
        // A blessing can interrupt conversation even without a visible
        // stage direction. Do not manufacture a particle or notice for it.
        for(const auto &e:events)
            if (field(e,"type")=="BlessingApplied") m.blessingUntil=now+1.1;
        if (now<m.blessingUntil || interrupted(reply)) m.pair={};
        if(!m.pair.from.empty()) {
            auto &p=m.pair;
            if(!p.acknowledged && now-p.at>=1 && first && second) {
                bonds.add(*first,*second,.14);
                p.acknowledged=true;
            }
            latest["exchange"]={{"from",p.from},{"to",p.to},{"at",p.at},{"affinity",p.affinity}};
        }
    }

  public:
    template<class Temperament>
    void publish(const Json &state,const Json &events,const Json &gesture,Json &reply,
                 bool confirmed,Temperament traits) {
        if (confirmed) observe(state,events,gesture,reply,traits);
        // latest has exactly the optional social channels, never "village".
        for (auto i=latest.begin();i!=latest.end();++i) reply[i.key()]=i.value();
    }
};
}
