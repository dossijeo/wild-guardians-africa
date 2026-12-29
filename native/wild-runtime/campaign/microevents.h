#pragma once
#include "micro-economy.h"
#include "micro-input.h"
#include "../../../src/world/wild-engine/entity-life.h"
#include <unordered_set>

namespace wild::campaign::micro {
inline bool interrupted(const Json &game) {
    return !game.at("pauses").empty() || workforce::present(game,"raid") || workforce::present(game,"result");
}
inline void checkCheckpoint(Json &game) {
    auto require=[](bool pass) {
        if (!pass) throw std::invalid_argument("Invalid microevent checkpoint");
    };
    auto bounded=[&](const Json &v,Tick hi,Tick lo=0) {
        require(v.is_number_integer() && v>=lo && v<=hi);
    };
    const bool active=game.contains("wildMicro");
    for (const auto &p:game.at("plants")) if (p.contains("microLoss")) {
        require(active && game.at("wildMicro").at("losses")==true && eligible(p,false));
        bounded(p.at("microLoss"),localCap(p),1);
    }
    if (!active) return;
    const auto &m=game.at("wildMicro");
    require(m.at("version")==1 && m.at("day")==game.at("day") && m.at("economy").is_boolean() &&
            m.at("losses").is_boolean() && (m.at("economy")==true || m.at("losses")==false));
    bounded(m.at("rng"),UINT32_MAX,1);
    bounded(m.at("serial"),simtime::limit);
    bounded(m.at("income"),800);
    bounded(m.at("previousIncome"),800);
    bounded(m.at("rewards"),cap(m,true));
    bounded(m.at("reserved"),cap(m,false));
    bounded(m.at("settled"),cap(m,false));
    bounded(m.at("ignored"),1000);
    bounded(m.at("remaining"),rest);
    bounded(m.at("idle"),18*second);
    bounded(m.at("tenths"),9);
    require(m.at("negative").is_array() && m.at("negative").size()<=2 &&
            m.at("wait").is_object() && m.at("penalty").is_object() && m.at("penalty").size()<=6);
    for (auto &v:m.at("negative")) bounded(v,120*second,1);
    for (auto &[key,v]:m.at("wait").items()) {
        auto *d=find(key);
        require(d || key=="emergency");
        bounded(v,(d?d->wait:360)*second,1);
    }
    for (auto &[key,v]:m.at("penalty").items()) {
        require(find(key)!=nullptr);
        bounded(v,6,1);
    }
    if (m.contains("ticket")) {
        auto &t=m.at("ticket");
        auto *d=find(t.at("type").get_ref<const std::string &>());
        require(d && m.at("serial")>0 && m.at("remaining")==0 && !interrupted(game) &&
            m.at("wait").contains(d->id) && m.at("penalty").contains(d->id) &&
            t.at("id")=="micro:"+m.at("serial").dump() && !game.at("ledger").at("entries").contains(t.at("id").get<std::string>()) &&
            anchor(game,*d,t.at("targetId")));
        bounded(t.at("remainingMicros"),d->duration*second,1);
    }
}

// These cues use the ordinary world effects bus, not worker tool contacts.
// Match src/microevents/feedback.js. All unlisted opportunities stay silent.
inline const char *touchSound(std::string_view type) {
    if (type=="seeds" || type=="rareseed") return "farm_seeds_drop";
    if (type=="grain") return "farm_sack_handle";
    if (type=="weeds") return "farm_plant_pull";
    if (type=="flower") return "farm_harvest_pick";
    if (type=="fallingdebris") return "wall_debris_small";
    return nullptr;
}
inline const char *finishSound(std::string_view type,int credit) {
    if (type=="seeds" && credit>0) return "eco_gain";
    if (type=="fireflies" || type=="spirit" || type=="star" || type=="pollen" || type=="rainbow")
        return "spirit_touch";
    return nullptr;
}

class Director {
    std::string touched;
    const char *contactCue=nullptr,*finishCue=nullptr;
    Json receipt;
    // Observations expire with the view. A restored ticket cannot be settled
    // until the new display confirms its target is still visible.
    std::unordered_set<std::string> visible;
    bool bound=false,blocked=false,moving=false;
    int speed=1;
    double frequency=1;
    Tick stable=0;
    bool shown(const Json &id) const { return visible.count(id.get_ref<const std::string &>())!=0; }
    Json *current(Json &game,const Json &t) const {
        if (!bound || blocked || interrupted(game) || !shown(t.at("targetId"))) return nullptr;
        return anchor(game,*find(t.at("type").get_ref<const std::string &>()),t.at("targetId"));
    }
    static void reduce(Json &v,Tick dt) {
        simulation::Remaining time(v.get<Tick>());
        time.advance(dt);
        v=time.micros;
    }
    static void age(Json &values,Tick dt) {
        for (auto it=values.begin();it!=values.end();) {
            reduce(*it,dt);
            if (*it==0) it=values.erase(it);
            else ++it;
        }
    }
    void invite(Json &game,Json &m,double opportunity) const {
        std::vector<const Json *> crops,wood;
        for (bool wall:{false,true})
            for (auto &p:game.at(wall?"structures":"plants"))
                if (shown(p.at("id")) && eligible(p,wall)) (wall?wood:crops).push_back(&p);
        const auto &biome=game.at("biome").get_ref<const std::string &>();
        const bool night=game.at("time")>=workforce::model::calendar::daySeconds,tired=m.at("ignored")>=3;
        auto &wait=m.at("wait"),&penalty=m.at("penalty"),&negative=m.at("negative");
        std::vector<std::pair<const Definition *,double>> pool;
        double total=0;
        for (const auto &d:catalogue) {
            if ((d.wood?wood:crops).empty() || !compatible(d,biome,night) || wait.contains(d.id) ||
                (d.category==Category::emergency && wait.contains("emergency")) ||
                (d.category==Category::nuisance && negative.size()>=2)) continue;
            total+=d.weight*(penalty.contains(d.id)?.35:1.)*(tired && d.category==Category::nuisance?.2:1.);
            pool.emplace_back(&d,total);
        }
        if (pool.empty()) return;
        Draws random{m.at("rng").get<std::uint32_t>()};
        const auto roll=random.next();
        m["rng"]=random.state;
        if (roll>=-std::expm1(-.075*frequency*(tired?.5:1.)*opportunity)) return;
        const double pick=random.next()*total;
        const auto &d=*std::find_if(pool.begin(),pool.end(),[&](const auto &r){return pick<r.second;})->first;
        auto &targets=d.wood?wood:crops;
        const auto &target=*targets[random.index(int(targets.size()))];
        m["rng"]=random.state;
        age(penalty,1);
        const std::string key(d.id);
        penalty[key]=6;
        wait[key]=d.wait*second;
        if (d.category==Category::emergency) wait["emergency"]=360*second;
        if (d.category==Category::nuisance) negative.push_back(120*second);
        const auto serial=m.at("serial").get<Tick>()+1;
        m["serial"]=serial;
        m["ticket"]={{"id","micro:"+std::to_string(serial)},{"type",key},
                     {"targetId",target.at("id")},{"remainingMicros",d.duration*second}};
    }
public:
    // Consume once on the confirming reply. None of this belongs to a slot.
    void publish(Json &reply) {
        if (contactCue) reply.at("cues").push_back(contactCue);
        if (finishCue) reply.at("cues").push_back(finishCue);
        if (!receipt.is_null()) reply["microReceipt"]=std::move(receipt);
        contactCue=finishCue=nullptr;
    }
    // An observation cannot change economic preferences, discard a reserved
    // loss, choose an event or set its payment. Use the same validation and
    // settlement paths as an explicit command.
    void observe(Json &game,Json view) {
        if (!view.is_object()) throw std::invalid_argument("Invalid field of view");
        std::string contact,completed;
        if (view.contains("contact")) {
            contact=view.at("contact").get<std::string>();
            view.erase("contact");
        }
        if (view.contains("completed")) {
            completed=view.at("completed").get<std::string>();
            view.erase("completed");
        }
        if (view.size()!=4 || !view.contains("visible") || !view.contains("speed") ||
            !view.contains("moving") || !view.contains("blocked"))
            throw std::invalid_argument("Invalid observation fields");
        const auto m=game.find("wildMicro");
        view["action"]="microSchedule";
        view["frequency"]="adaptive";
        view["economy"]=m==game.end() || m->at("economy")==true;
        view["losses"]=m!=game.end() && m->at("losses")==true;
        if (!command(game,std::move(view))) throw std::invalid_argument("Invalid field of view");
        if (!moving && !contact.empty() && contact!=touched) {
            const auto &active=game.at("wildMicro");
            // Scheduling above has already checked visibility, pauses and eligibility.
            if (active.contains("ticket") && active.at("ticket").at("id")==contact) {
                touched=contact;
                contactCue=touchSound(active.at("ticket").at("type").get_ref<const std::string &>());
            }
        }
        // An expired gesture has no effect on a subsequent ticket or the clock.
        if (!completed.empty()) command(game,{{"action","microSettle"},{"ticket",completed},{"outcome","completed"}});
    }
    bool command(Json &game,Json input) {
        input.erase("observeEvents");
        if (!validInput(input)) return false;
        const auto &action=input.at("action");
        if (action=="microSettle") {
            if (!bound) return false;
            auto &m=state(game);
            if (!m.contains("ticket") || m.at("ticket").at("id")!=input.at("ticket")) return false;
            const auto &t=m.at("ticket");
            auto *target=current(game,t);
            if (target && input.at("outcome")=="completed") {
                const auto &type=t.at("type").get_ref<const std::string &>();
                const int credit=settle(game,m,*find(type),*target,true);
                receipt={{"ticket",t.at("id")},{"delta",credit}};
                finishCue=finishSound(type,credit);
            }
            cancel(m);
            return target!=nullptr;
        }
        auto &m=state(game);
        bound=action=="microSchedule";
        visible.clear();
        if (bound) {
            for (auto &id:input.at("visible")) visible.emplace(id.get<std::string>());
            speed=input.at("speed");
            frequency=input.at("frequency")=="high"?1.5:input.at("frequency")=="low"?.45:1.;
            moving=input.at("moving");
            blocked=input.at("blocked");
        }
        if (!bound || moving || blocked) stable=0;
        m["economy"]=bound && input.at("economy")==true;
        const bool losses=m.at("economy")==true && input.at("losses")==true;
        if (!losses && m.at("losses")==true)
            for (auto &plant:game.at("plants")) plant.erase("microLoss");
        m["losses"]=losses;
        if (m.contains("ticket") && !current(game,m.at("ticket"))) cancel(m);
        return true;
    }
    void advance(Json &game,Tick consumed) {
        if (!consumed) return;
        if (!bound) {
            // A client without a microevent display may still advance a restored game.
            if (game.contains("wildMicro")) cancel(game.at("wildMicro"));
            return;
        }
        auto &m=state(game);
        const auto scaled=consumed*(10/speed)+m.at("tenths").get<int>();
        const Tick dt=scaled/10;
        m["tenths"]=scaled%10;
        if (!dt) return;
        age(m.at("wait"),dt);
        age(m.at("negative"),dt);
        if (m.contains("ticket")) {
            auto &t=m.at("ticket");
            auto *target=current(game,t);
            if (target) {
                reduce(t.at("remainingMicros"),dt);
                if (t.at("remainingMicros")!=0) return;
                settle(game,m,*find(t.at("type").get_ref<const std::string &>()),*target,false);
            }
            cancel(m);
            return;
        }
        const Tick idle=m.at("idle"),quiet=m.at("remaining");
        const auto skip=std::max({quiet,9*second-idle,800000-stable});
        reduce(m.at("remaining"),dt);
        m["idle"]=std::min(18*second,idle+dt);
        stable=moving?0:std::min<Tick>(800000,stable+dt);
        if (blocked || moving || dt<=skip || visible.empty() || interrupted(game)) return;
        invite(game,m,simtime::seconds(dt-skip)*std::min(1.,simtime::seconds(idle+dt-6*second)/12.));
    }
    void reconcile(Json &game,bool coreAction) const {
        if (!game.contains("wildMicro")) return;
        auto &m=state(game);
        if (coreAction) m["idle"]=0;
        if (m.contains("ticket") && (coreAction || interrupted(game) || (bound && !current(game,m.at("ticket")))))
            cancel(m);
        if (coreAction && m.at("losses")==true)
            for (auto &p:game.at("plants")) if (!eligible(p,false)) p.erase("microLoss");
    }
};
} // namespace wild::campaign::micro
