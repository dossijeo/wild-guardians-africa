#pragma once
#include "micro-checkpoint.h"
#include "micro-input.h"
#include "micro-sounds.h"
#include <unordered_set>

namespace wild::campaign::micro {
class Director {
    std::string touched,completed;
    const char *appearCue=nullptr,*contactCue=nullptr,*finishCue=nullptr;
    Json receipt;
    Notify notify;
    std::unordered_set<std::string> visible;
    bool bound=false,blocked=false,moving=false,frozen=false;
    int speed=1;
    double frequency=1;
    Tick stable=0,spacing=rest;
    bool shown(const Json &id) const { return visible.count(id.get_ref<const std::string &>())!=0; }
    static void reduce(Json &v,Tick dt) { v=std::max<Tick>(0,v.get<Tick>()-dt); }
    static void age(Json &values,Tick dt) {
        for (auto it=values.begin();it!=values.end();) {
            reduce(*it,dt);
            if (*it==0) it=values.erase(it);
            else ++it;
        }
    }
    void invite(Json &game,Json &m,double opportunity) const {
        if (used(m)>=6 || m.at("serial")>=simtime::limit) return;
        const bool first=m.at("seen")==false;
        const bool night=game.at("time")>=workforce::model::calendar::daySeconds;
        auto &wait=m.at("wait");
        if (first) {
            if (night || wait.contains("seeds")) return;
            for (const auto &p:game.at("plants")) {
                if (!shown(p.at("id")) || !eligible(p,false)) continue;
                if (!unavailable(game,m,Effect::coin,p,bool(notify))) issue(game,m,catalogue[0],p);
                return;
            }
            return;
        }
        // Roll for a scheduling opportunity before walking large crop arrays.
        // Selection and anchor draws use only the viable pool and a private RNG.
        Draws random{m.at("rng").get<std::uint32_t>()};
        const auto roll=random.next();
        m["rng"]=random.state;
        if (roll>=-std::expm1(-.075*frequency*opportunity)) return;
        std::array<std::vector<const Json *>,5> targets;
        for (const auto &p:game.at("plants")) {
            if (!shown(p.at("id")) || !eligible(p,false)) continue;
            for (auto effect:{Effect::coin,Effect::awakening,Effect::growth,Effect::water})
                if (!unavailable(game,m,effect,p,bool(notify))) targets[size_t(effect)].push_back(&p);
        }
        for (const auto &s:game.at("structures"))
            if (shown(s.at("id")) && eligible(s,true) && !unavailable(game,m,Effect::coin,s,bool(notify)))
                targets.back().push_back(&s);
        const auto &biome=game.at("biome").get_ref<const std::string &>();
        const auto &recent=m.at("recent");
        const auto *prior=recent.empty()?nullptr:find(recent.back().get_ref<const std::string &>());
        auto choices=[&](const Definition &d)->const auto &{return d.wood?targets.back():targets[size_t(d.effect)];};
        std::array<const Definition*,std::size(catalogue)> pool{};
        size_t count=0;
        for (const auto &d:catalogue) {
            if (!compatible(d,biome,night) || wait.contains(d.id) || choices(d).empty() ||
                (d.category==Category::emergency && (wait.contains("emergency") || m.at("emergencyGap")!=0))) continue;
            pool[count++]=&d;
        }
        if (!count) return;
        auto avoid=[&](auto reject) {
            if (!std::all_of(pool.begin(),pool.begin()+count,reject))
                count=size_t(std::remove_if(pool.begin(),pool.begin()+count,reject)-pool.begin());
        };
        if (prior) {
            avoid([&](const Definition *d){return d->family==prior->family;});
            avoid([&](const Definition *d){return std::find(recent.begin(),recent.end(),d->id)!=recent.end();});
        }
        double total=0;
        for (size_t i=0;i<count;++i) total+=pool[i]->weight;
        double pick=random.next()*total;
        size_t index=0;
        while (index+1<count && pick>=pool[index]->weight) pick-=pool[index++]->weight;
        const auto &d=*pool[index];
        const auto &list=choices(d);
        issue(game,m,d,*list[random.index(int(list.size()))]);
        m["rng"]=random.state;
    }

    // Only the owner of the current ticket may close or claim it. Every
    // settlement publishes one receipt independent of the frame balance.
    bool resolve(Json &game,bool claim,const char *forced=nullptr,bool expired=false) {
        auto &m=game.at("wildMicro");
        auto &t=m.at("ticket");
        const auto &d=*find(t.at("type").get_ref<const std::string &>());
        const bool attempted=touched==t.at("id") || claim;
        const char *reason=forced;
        Json *target=nullptr;
        if (!reason) {
            if (interrupted(game) || blocked || !bound) reason="interrupted";
            else if (!(target=anchor(game,d,t.at("targetId")))) reason="target";
            else if (const auto *why=unavailable(game,m,d.effect,*target,bool(notify),m.value("waterIndex",-1)))
                reason=why;
            else if (!shown(t.at("targetId"))) reason="target";
        }
        if (!reason && !claim && !expired) return true;
        const bool success=!reason && claim;
        expired=expired && !reason;
        const int delta=success && d.effect==Effect::coin?1:0;
        const int bit=familyBit(d.family);
        const auto family=std::to_string(int(d.family));
        bool suggest=false;
        if (success) {
            apply(game,m,d,*target,notify);
            m["learned"]=m.at("learned").get<int>()|bit;
            m["failures"].erase(family);
            m["ignored"]=0;
            finishCue=finishSound(d.id,delta);
        } else if (expired) {
            if (!attempted) m["ignored"]=std::min(1000,m.at("ignored").get<int>()+1);
            else {
                auto &failures=m.at("failures");
                const int prev=failures.value(family,0);
                failures[family]=std::min(2,prev+1);
                suggest=prev==1;
            }
        }
        receipt={{"ticket",t.at("id")},{"type",t.at("type")},{"targetId",t.at("targetId")},
            {"effect",code(d.effect)},{"amount",success?amount(d.effect):0},{"delta",delta},
            {"result",success?"success":expired?"expired":"cancelled"},
            {"reason",reason?reason:expired?"expired":"ok"},{"attempted",attempted},{"suggestHold",suggest},
            {"value",workforce::present(game,"awakenings")?
                energyPercent(game.at("awakenings").value("progress",0.),workforce::model::blessing.maximum):0}};
        cancel(m,spacing);
        touched.clear();
        return success;
    }
  public:
    Director()=default;
    template<class Routes> explicit Director(Routes &routes) {
        notify=[&routes](Json &game,const Json &p,const std::string *task) {
            if (task) routes.releaseJobs(game,p.at("id").get_ref<const std::string &>(),false,task);
            routes.changed();
        };
    }
    bool visibleTicket(const Json &game) const {
        return bound && !blocked && !frozen && !paused(game) && !interrupted(game) &&
            game.contains("wildMicro") && game.at("wildMicro").contains("ticket") &&
            shown(game.at("wildMicro").at("ticket").at("targetId"));
    }
    void publish(Json &reply) {
        if (appearCue && reply.contains("microevent")) reply.at("cues").push_back(appearCue);
        if (contactCue) reply.at("cues").push_back(contactCue);
        if (finishCue) reply.at("cues").push_back(finishCue);
        if (!receipt.is_null()) reply["microReceipt"]=std::move(receipt);
        appearCue=contactCue=finishCue=nullptr;
    }
    void observe(Json &game,Json view) {
        if (!view.is_object()) throw std::invalid_argument("Invalid field of view");
        const auto contact=view.value("contact","");
        const auto done=view.value("completed","");
        const auto rate=view.value("frequency","adaptive");
        const bool pause=view.value("paused",false);
        for (auto k:{"contact","completed","frequency","paused"}) view.erase(k);
        if (view.size()!=4 || !view.contains("visible") || !view.contains("speed") ||
            !view.contains("moving") || !view.contains("blocked"))
            throw std::invalid_argument("Invalid observation fields");
        view["action"]="microSchedule";
        view["frequency"]=rate;
        view["economy"]=rate!="off";
        view["losses"]=false;
        if (pause) view["blocked"]=false;
        if (!command(game,std::move(view),pause)) throw std::invalid_argument("Invalid field of view");
        if (!visibleTicket(game)) return;
        const auto &ticket=game.at("wildMicro").at("ticket");
        if (!moving && !contact.empty() && contact!=touched && ticket.at("id")==contact) {
            touched=contact;
            contactCue=touchSound(ticket.at("type").get_ref<const std::string &>());
        }
        // A watering action or harvest on this simulation tick goes first.
        if (!done.empty() && ticket.at("id")==done) completed=done;
    }
    bool command(Json &game,Json input,bool pause=false) {
        input.erase("observeEvents");
        if (!validInput(input)) return false;
        const auto &action=input.at("action");
        if (action=="microSettle") {
            if (!bound || frozen || paused(game)) return false;
            auto &m=state(game);
            if (!m.contains("ticket") || m.at("ticket").at("id")!=input.at("ticket")) return false;
            const bool claim=input.at("outcome")=="completed";
            const bool success=resolve(game,claim,claim?nullptr:"interrupted");
            return success || !claim;
        }
        completed.clear();
        bound=action=="microSchedule" && input.at("frequency")!="off" && input.at("economy")==true;
        visible.clear();
        frozen=pause;
        if (bound) {
            for (auto &id:input.at("visible")) visible.emplace(id.get<std::string>());
            speed=input.at("speed");
            const auto &rate=input.at("frequency");
            frequency=rate=="high"?1.5:rate=="low"?.45:1.;
            spacing=(rate=="high"?15:rate=="low"?45:25)*second;
            moving=input.at("moving");
            blocked=input.at("blocked");
        }
        if (!bound || moving || blocked || frozen) stable=0;
        if (!bound && !game.contains("wildMicro")) return true;
        auto &m=state(game);
        m["economy"]=bound;
        m["losses"]=false;
        if (m.contains("ticket") && (!bound || (!frozen && !paused(game)))) resolve(game,false);
        return true;
    }
    void advance(Json &game,Tick consumed) {
        const auto done=std::exchange(completed,std::string{});
        if (!bound) {
            if (consumed && game.contains("wildMicro")) cancel(game.at("wildMicro"),spacing);
            return;
        }
        if (frozen || paused(game)) return;
        auto &m=state(game);
        const auto scaled=consumed*(10/speed)+m.at("tenths").get<int>();
        const Tick dt=scaled/10;
        m["tenths"]=scaled%10;
        age(m.at("wait"),dt);
        if (m.contains("ticket")) {
            // observe() sampled completion before this step consumed time. A
            // live claim wins over expiry within this step, never over a farm
            // action that made its benefit obsolete during the same step.
            if (!done.empty() && m.at("ticket").at("id")==done) { resolve(game,true);return; }
            auto &t=m.at("ticket");
            reduce(t.at("remainingMicros"),dt);
            resolve(game,false,nullptr,t.at("remainingMicros")==0);
            return;
        }
        if (!dt || !receipt.is_null()) return;
        const Tick idle=m.at("idle"),quiet=m.at("remaining");
        const auto skip=std::max({quiet,9*second-idle,800000-stable});
        reduce(m.at("remaining"),dt);
        m["idle"]=std::min(18*second,idle+dt);
        stable=moving?0:std::min<Tick>(800000,stable+dt);
        if (blocked || moving || dt<skip || visible.empty() || interrupted(game) ||
            game.value("initialPreparation",false))
            return;
        invite(game,m,simtime::seconds(dt-skip)*std::min(1.,simtime::seconds(idle+dt-6*second)/12.));
        if (m.contains("ticket")) appearCue=appearSound(m.at("ticket").at("type").get_ref<const std::string &>());
    }
    void reconcile(Json &game,bool coreAction) {
        if (!game.contains("wildMicro")) return;
        auto &m=state(game);
        if (coreAction) { m["idle"]=0; stable=0; }
        if (m.contains("ticket")) {
            if (interrupted(game) || coreAction) resolve(game,false,"interrupted");
            else if (bound && !paused(game) && !frozen) resolve(game,false);
        }
    }
};
} // namespace wild::campaign::micro
