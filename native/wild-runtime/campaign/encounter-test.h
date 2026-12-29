#pragma once
#include "native-slot.h"
#include "../animal-strike.h"
#include <algorithm>
#include <iostream>

extern "C" int spatial_body_count();
extern "C" int nav_intent_route_reservation_count();

namespace wild::campaign::test {
// Travel speed changes when a shift reaches the first crop. Use the same
// gameplay trace to locate a real carriage interval before scheduling the
// alarm, then replay from the original hiring checkpoint.
inline constexpr double duringDelivery=-1.;
template<class Replay> double deliveryAlarm(Replay &probe,nlohmann::json setup) {
    using Json=nlohmann::json;
    setup["dayPlan"]={{"at",290.},{"done",false},{"group",Json::array({"warthog"})}};
    probe.start(setup);
    int carrying=0;
    for (int i=1;i<=800;++i) {
        const Json frame=probe.send({{"action","advance"},{"seconds",.25},{"requestId",i}});
        const auto &actors=frame.at("actors");
        const bool active=std::any_of(actors.begin(),actors.end(),[](const Json &a) {
            return a.is_array() && a.at(2)=="carry";
        });
        if (active && ++carrying==7) return frame.at("time").get<double>();
        if (!active) carrying=0;
    }
    throw std::runtime_error("No sustained crate transport for alarm");
}

template<class Replay> void combatChecks(nlohmann::json scene,const nlohmann::json &order) {
    using Json=nlohmann::json;
    Replay run;
    auto step=[&](int request,double seconds=.25)->Json {
        return run.send({{"action","advance"},{"seconds",seconds},{"requestId",request}});
    };
    auto sample=[](const Json &v) {
        const auto count=spatial_body_count();
        const auto leases=nav_intent_route_reservation_count();
        if (leases<0 || leases>count) throw std::runtime_error("Invalid spatial ownership");
        Json row={{"bodies",count}};
        for (auto k:{"time","elapsed","day","money","actors","placed","defense","raid","gesture","workers"})
            row[k]=v.at(k);
        return row;
    };
    for (int mode:{0,1,2,3,4,5,6,7}) {
        auto setup=scene;
        if (mode==4) {
            run.start(scene);
            run.send(order);
            setup=run.save();
            setup["dayPlan"]={{"at",deliveryAlarm(run,setup)},{"done",false},{"group",Json::array({"warthog"})}};
        } else {
            setup["pauses"]=Json::array();
            setup["time"]=setup["elapsed"]=322.875;
            setup["nightPlan"]={{"at",323.},{"introductory",true},{"done",false},{"group",Json::array({"warthog"})},
                {"actors",Json::array({Json{{"species","warthog"},{"hits",2}}})}};
        }
        if (mode==6) {
            setup["structures"].front()["hp"]=127;
            setup["ledger"]["balance"]["n"]="1200";
        }
        run.start(setup);
        Json frame;
        int n=0;
        do { frame=step(++n); } while (n<800 && frame.at("raid")!=true);
        if (frame.at("raid")!=true) throw std::runtime_error("Missing danger");
        if (mode==1) {
            do { frame=step(++n); } while (n<90 && frame.at("actors").back().at("status")!="attacking");
            if (frame.at("actors").back().at("status")!="attacking") throw std::runtime_error("No pending strike");
        }
        if (mode==2 || mode==3) {
            const auto &house=setup.at("structures").front();
            const auto &animal=frame.at("actors").back();
            Json cast=mode==2?Json{{"action","attack"},{"targetId",animal.at("id")}}:
                              Json{{"action","shield"},{"x",house.at("x")},{"z",house.at("z")}};
            if (run.send(cast).at("note")!="") throw std::runtime_error("No cast before save");
            frame=step(++n,.08);
            if (frame.at("gesture").is_null()) throw std::runtime_error("Missing guardian gesture");
        }
        if (mode==4) {
            frame=step(++n,.125);
            if (frame.at("placed").at("crates").size()!=1 || nav_intent_route_reservation_count()<1)
                throw std::runtime_error("Missing loose cargo or live flight");
        }
        if (mode>=5) {
            const auto reached=[&] {
                const auto &s=frame.at("placed").at("structures").front();
                if (mode==5) return s.at("hp")==580;
                if (mode==6) return s.at("status")=="collapsing";
                return frame.at("actors").back().at("status")=="retreating";
            };
            while (n<150 && frame.at("raid")==true && !reached()) frame=step(++n);
            if (frame.at("raid")!=true || !reached()) throw std::runtime_error("Missed combat checkpoint");
            if (mode==6) frame=step(++n,.125);
        }
        auto cut=sample(frame);
        // A pending wind-up must resume exactly. A committed impact belongs
        // only to the original presentation, never to the reopened session.
        // Normalize the expectation only, so a replayed effect fails the test.
        if (mode>=5) {
            auto &defense=cut.at("defense");
            auto effects=defense.value("animalStrikes",Json::array());
            size_t committed=0;
            for (auto it=effects.begin();it!=effects.end();) {
                const auto *art=strike::find(it->at(1).template get<std::string>());
                const double t=it->at(5);
                if (!art || !(t>=0 && t<art->duration)) throw std::runtime_error("Invalid strike clock");
                if (t<art->contact) { ++it; continue; }
                ++committed;
                it=effects.erase(it);
            }
            if (mode==5 && committed!=1) throw std::runtime_error("Expected one committed strike");
            if (effects.empty()) defense.erase("animalStrikes");
            else defense["animalStrikes"]=std::move(effects);
        }
        auto saved=run.save();
        if (saved.contains("events")) throw std::runtime_error("Event history in snapshot");
        const auto &record=saved.at("wildEncounter");
        if (record.contains("origin") || record.contains("steps") || record.contains("events") ||
            record.at("orders").size()!=1 || saved.at("raid").contains("reservations"))
            throw std::runtime_error("Derived state in snapshot");
        if (!nativeSlot(saved)) throw std::runtime_error("No native encounter slot");
        auto follow=[&](bool reopen) {
            Json outcome=Json::object();
            int paid=0;
            bool cleared=false;
            for (int i=1;i<=360;++i) {
                const auto f=step(n+i,i==1?.032:.25);
                if (reopen && i==1) {
                    const auto boundary=sample(f);
                    const auto checkpoint=run.save();
                    const auto again=run.start(checkpoint);
                    if (sample(again)!=boundary || !again.at("cues").empty())
                        throw std::runtime_error("Divergent second checkpoint "+std::to_string(mode)+" "+Json::diff(boundary,sample(again)).dump());
                }
                if (f.at("advanceAck").at("inputMicrosConsumed")<=0) throw std::runtime_error("Stalled action");
                for (const auto &cue:f.at("cues")) if (cue=="eco_crop_sold") ++paid;
                if (f.at("raid")==false) {
                    cleared=true;
                    if (mode!=4 || paid) break;
                }
            }
            if (!cleared || paid!=(mode==4?1:0)) throw std::runtime_error("Unsettled encounter");
            auto end=run.save();
            if (end.contains("wildEncounter")) throw std::runtime_error("Record leaked into workday");
            for (auto k:{"structures","commandIds"}) outcome[k]=end.at(k);
            outcome["balance"]=end.at("ledger").at("balance");
            outcome["paid"]=paid;
            if (mode!=4 && (spatial_body_count() || nav_intent_route_reservation_count()))
                throw std::runtime_error("Leaked wave ownership");
            return outcome;
        };
        const auto expected=follow(false);
        const auto restored=run.start(saved);
        if (sample(restored)!=cut || !restored.at("cues").empty())
            throw std::runtime_error("Changed live checkpoint "+std::to_string(mode)+" "+Json::diff(cut,sample(restored)).dump());
        const auto after=follow(true);
        if (after!=expected) throw std::runtime_error("Divergent continuation "+std::to_string(mode));
        std::cout<<"Combat resume "<<mode<<" bytes="<<record.dump().size()<<" bodies="<<cut.at("bodies")
                 <<std::endl;
        if (mode==2) {
            for (int bad:{0,1,2,3,4,5}) {
                auto invalid=saved;
                if (!bad) invalid["wildEncounter"]["version"]=1;
                else if (bad==1) invalid["wildEncounter"]["orders"][0]["actor"]="animal-0";
                else if (bad==5) invalid["wildEncounter"]["origin"]=nullptr;
                else if (bad==4) invalid["wildEncounter"]["focus"]="structure-0";
                else if (bad==3) invalid["activeGesture"]["at"]=0;
                else invalid["raid"]["animals"][0]["hitsRemaining"]=77;
                bool rejected=false;
                try { run.start(invalid); } catch (const std::invalid_argument &) { rejected=true; }
                if (!rejected) throw std::runtime_error("Accepted changed combat checkpoint");
            }
        }
    }
}
} // namespace wild::campaign::test
