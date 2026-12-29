#pragma once
#include "harvest.h"
#include "fertility.h"
#include "view.h"
#include <algorithm>
#include <array>
#include <iostream>
#include <utility>

namespace wild::campaign::test {
inline void blessingLightClock() {
    using J=nlohmann::json;
    presentation::BlessingLights lights;
    auto publish=[](presentation::BlessingLights &owner,double now,bool live,const char *event=nullptr){
        J rows=J::array(),events=J::array();
        if (live) rows.push_back(J::array({"blessing",2,3,.75,std::fmod(now,10.),10,"plant-42",1.3,1.}));
        if (event) events.push_back({{"type",event},{"targetId","plant-42"},{"presentation",{{"elapsed",now}}}});
        owner.publish(rows,events,now);
        return rows;
    };
    const auto pending=publish(lights,8.,true,"BlessingApplied");
    if (pending.at(0).at(8)!=0 || pending!=publish(lights,8.,true) ||
        publish(lights,10.049999,true).at(0).at(8)!=0 ||
        publish(lights,10.05,true).at(0).at(8)!=1)
        throw std::runtime_error("Awakening light clock or pause");
    const auto lost=publish(lights,11.,false,"BlessingDestroyed");
    if (lost.size()!=1 || lost.at(0).at(8)!=1 || lost!=publish(lights,11.,false) ||
        std::abs(publish(lights,11.325,false).at(0).at(8).get<double>()-.5)>1e-8 ||
        !publish(lights,11.65,false).empty())
        throw std::runtime_error("Blessing fade");
    publish(lights,12.,true,"BlessingApplied");
    if (!publish(lights,13.,false,"BlessingRemoved").empty())
        throw std::runtime_error("Hidden blessing flashed on loss");
    presentation::BlessingLights restored;
    if (publish(restored,12.,true).at(0).at(8)!=1 ||
        publish(restored,12.,false,"BlessingRemoved").size()!=1)
        throw std::runtime_error("Restored blessing hidden or replayed");
}
inline void blessingLoss() {
    using Json=nlohmann::json;
    for (bool plant:{true,false}) for (bool removed:{true,false}) {
        Json game={{"elapsed",23923.57},{"sequence",17},{"_commandEvents",Json::array()},
                   {"awakenings",{{"total",2},{"destroyed",0}}}};
        Json row={{"id",plant?"plant-2818":"structure-2"},{"x",77.5},{"z",6},
                  {"blessing",{{"ordinal",1},{"day",39}}}};
        if (plant) row.update(Json{{"species","girasol"},{"growth",180},{"alive",false}});
        else row["kind"]="wall";
        const auto expected=row.at("blessing");
        workforce::loseBlessing(game,row,removed);
        workforce::loseBlessing(game,row,removed);
        const auto &events=game.at("_commandEvents");
        if (row.contains("blessing") || game.at("awakenings").at("destroyed")!=1 ||
            game.at("sequence")!=18 || events.size()!=1) throw std::runtime_error("Repeated blessing loss");
        const auto &e=events.front(),&source=e.at("presentation").at("source");
        if (e.at("type")!=(removed?"BlessingRemoved":"BlessingDestroyed") ||
            e.at("targetId")!=row.at("id") || e.at("kind")!=(plant?"plant":"wall") ||
            e.at("blessing")!=expected || e.at("removed")!=removed || source.at("kind")!=e.at("kind") ||
            source.at("id")!=row.at("id") || source.contains("species")!=plant ||
            source.contains("growth")!=plant || (plant && (source.at("species")!="girasol" ||
            source.at("growth")!=180 || row.contains("kind"))))
            throw std::runtime_error("Invalid blessing loss source");
    }
}
// Replay the last tick of a normal night twice. The first run is untouched.
// For the boundary replay only, start one point short and let the recorded
// harvest, defense and settlement supply the final point.
template<class Replay> auto chargeAtDawn(nlohmann::json before) {
    using Json=nlohmann::json;
    if (energyPercent(29.,100.)!=29 || energyPercent(0.,80.)!=0 || energyPercent(40.,80.)!=50 ||
        energyPercent(79.999999,80.)!=99 || energyPercent(80.,80.)!=100)
        throw std::runtime_error("Awakening progress does not follow campaign charge");
    const auto &p=before.at("plants").front();
    const Json seed={{"action","plant"},{"crop",0},{"x",p.at("x")},{"z",p.at("z")}};
    before.at("awakenings").at("progress")=99;
    Replay replay;
    if (replay.start(before).at("energy")!=99) throw std::runtime_error("Premature awakening");
    const auto dawn=replay.send({{"action","advance"},{"requestId",1},{"seconds",.25}});
    if (dawn.at("day")!=2 || dawn.at("energy")!=100 || dawn.at("hiring")!=true)
        throw std::runtime_error("Missed awakening at dawn");
    replay.send({{"action","hire"},{"crew",{1,0,0,0}}});
    const auto planted=replay.send(seed);
    const auto &options=planted.at("defense").at("blessings");
    if (planted.at("note")!="" || options.size()!=1) throw std::runtime_error("Missing awakening target");
    const auto ready=replay.save();
    const auto loaded=replay.start(ready);
    if (loaded.at("energy")!=100 || loaded.at("defense").at("canBless")!=true ||
        loaded.at("defense").at("blessings")!=options)
        throw std::runtime_error("Ready target lost on reopening");
    const Json cast={{"action","bless"},{"targetId",options.at(0).at(0)}};
    auto cues=[](const Json &v) {
        const auto &rows=v.at("cues");
        return std::count(rows.begin(),rows.end(),"spirit_power_activate");
    };
    const auto spent=replay.send(cast);
    if (spent.at("note")!="" || spent.at("energy")!=0 || cues(spent)!=1)
        throw std::runtime_error("Awakening feedback");
    const auto &ritual=spent.at("gesture");
    if (ritual.at("kind")!="awakening" || ritual.at("targetId")!=cast.at("targetId") ||
        ritual.at("at")!=spent.at("elapsed") || ritual.at("contact").at("x")!=options.at(0).at(1) ||
        ritual.at("contact").at("z")!=options.at(0).at(2))
        throw std::runtime_error("Awakening did not follow the confirmed plant");
    const auto saved=replay.save();
    const auto restored=replay.start(saved);
    const auto repeated=replay.send(cast);
    const auto final=replay.save();
    if (saved.contains("activeGesture") || !restored.at("gesture").is_null() ||
        !repeated.at("gesture").is_null()) throw std::runtime_error("Replayed ritual");
    if (restored.at("energy")!=0 || restored.at("defense").at("canBless")!=false ||
        cues(restored) || cues(repeated) || repeated.at("note")!="rejected" ||
        final.at("commandIds").size()!=ready.at("commandIds").size()+1 ||
        final.at("commandIds")!=saved.at("commandIds") || final.at("awakenings").at("total")!=1 ||
        final.at("plants")!=saved.at("plants") || final.at("ledger")!=ready.at("ledger"))
        throw std::runtime_error("Repeated awakening after reopening");
    // Exercise the same quotation independently at the exact seed
    // boundary, and with sources of income that need no new sowing.
    {
        Json q=ready;
        auto &cash=q.at("ledger").at("balance").at("n");
        cash=std::to_string(dawn::cheapestSeed());
        if (dawn::reservedCrop(q)) throw std::runtime_error("Exact seed budget denied");
        cash=std::to_string(dawn::cheapestSeed()-1);
        auto &plots=q.at("plants");
        if (dawn::reservedCrop(q)!=&plots.front()) throw std::runtime_error("Missing reserve");
        auto second=plots.front();
        second["id"]="other";
        plots.push_back(second);
        if (dawn::reservedCrop(q)) throw std::runtime_error("Ignored second harvest");
        plots.back()["centerId"]=nullptr;
        if (!dawn::reservedCrop(q)) throw std::runtime_error("Counted an isolated field");
        q.at("crates").push_back(Json{{"centerId",plots.front().at("centerId")},{"delivered",nullptr}});
        if (dawn::reservedCrop(q)) throw std::runtime_error("Ignored pending sale");
        q.at("crates").back()["delivered"]=true;
        if (!dawn::reservedCrop(q)) throw std::runtime_error("Counted a settled sale");
        q.at("structures").push_back(Json{{"kind","wall"},{"status","intact"},{"cost",10},{"hp",1},{"maxHp",100}});
        if (dawn::reservedCrop(q)) throw std::runtime_error("Ignored last coin of salvage");
        q.at("structures").back()["status"]="ruined";
        if (!dawn::reservedCrop(q)) throw std::runtime_error("Counted ruined wall");
    }
    // The first delivery pays 11 or 14 depending on who picked it. Fund
    // only this payroll fixture, leaving the actual dawn and exports intact.
    auto payroll=ready;
    const auto balance=workforce::coins(payroll.at("ledger"));
    if (balance!=521 && balance!=524) throw std::runtime_error("Unexpected day two seed balance");
    if (balance==521) workforce::post(payroll.at("ledger"),"test-payroll-funding",3);
    // Spend down to four or fourteen coins in the same live day. Neither
    // order of actions may consume the last means of planting again.
    for (bool tight:{true,false}) for (bool blessFirst:{true,false}) {
        replay.start(payroll);
        const Json extra={{"action","extra"},{"targetId",ready.at("structures").front().at("id")},
                          {"crew",tight?Json{4,3,4,4}:Json{4,2,5,4}}};
        const auto first=replay.send(blessFirst?cast:extra);
        if (first.at("note")!="" || first.at("money")!=(blessFirst?524:tight?4:14))
            throw std::runtime_error("Awakening budget setup");
        const auto committed=replay.save();
        const auto opened=replay.start(committed);
        const bool offered=!tight && !blessFirst;
        for (const auto *v:{&first,&opened}) {
            const auto &menu=v->at("defense");
            if (menu.at("canBless")!=offered || menu.at("blessings").size()!=size_t(offered) ||
                menu.contains("blessingTerms")!=offered)
                throw std::runtime_error("Incorrect awakening offer after payroll");
        }
        const auto second=replay.send(blessFirst?extra:cast);
        const auto after=replay.save();
        if (tight) {
            if (second.at("note")!="rejected" || cues(second))
                throw std::runtime_error("Last seed reserve consumed");
            for (const char *key:{"workers","plants","tasks","ledger","awakenings","commandIds"})
                if (after.at(key)!=committed.at(key)) throw std::runtime_error(std::string("Rejected order changed ")+key);
        } else if (second.at("note")!="" || second.at("money")!=14 || second.at("energy")!=0)
            throw std::runtime_error("Funded awakening refused");
        const auto resumed=replay.start(after);
        if (tight && !blessFirst) {
            if (resumed.at("energy")!=100 || resumed.at("money")!=4 || resumed.at("defense").at("canBless")!=false)
                throw std::runtime_error("Last harvest not protected on reopen");
        } else if (replay.send({{"action","plant"},{"crop",0},{"x",84},{"z",6}}).at("note")!="")
            throw std::runtime_error("Unable to sow after awakening");
    }
    std::cout<<"Awakening at dawn: 99 -> 100, saved ready, one cast, saved spent, no replay\n";
    return std::make_pair(ready,saved);
}

template<class Replay> void blessingControl(nlohmann::json scene,const nlohmann::json &order) {
    blessingLoss();
    using namespace workforce;
    using Json=nlohmann::json;
    const auto id=scene.at("plants").front().at("id");
    const Json cast={{"action","bless"},{"targetId",id}};
    scene.at("awakenings")["progress"]=100;
    scene["dayPlan"]={{"at",250},{"done",true}};
    // Android import, four new contracts. The selected plant has an
    // incoming worker and other workers have routes past that reservation.
    for (bool restore:{false,true}) {
        Json field=scene;
        field.erase("workerNativeAuthorityCheckpoint");
        field["wildSession"]=1;
        field["tutorial"]["basicSkipped"]=true;
        field["tutorial"]["step"]="done";
        Replay action;
        action.start(field);
        auto previous=action.send(order).at("actors");
        double gap=100;
        for (int tick=1;tick<=240;++tick) {
            if (tick==121) {
                auto applied=action.send(cast);
                if (restore) applied=action.start(action.save());
                if (applied.at("note")!="" || applied.at("energy")!=0 || applied.at("actors").size()!=previous.size())
                    throw std::runtime_error("Awakening interrupted the admission frame");
                for (size_t i=0;i<previous.size();++i)
                    for (int column:{0,3,4}) if (applied.at("actors")[i][column]!=previous[i][column])
                        throw std::runtime_error("Awakening displaced a worker");
            }
            const auto view=action.send({{"action","advance"},{"requestId",tick},
                {"seconds",.0335},{"micros",33500}});
            if (view.at("advanceAck").at("inputMicrosConsumed")!=33500 || view.at("workers")!=4)
                throw std::runtime_error("Lost a contract or time during awakening");
            const auto &actors=view.at("actors");
            using Point=std::array<double,2>;
            auto position=[](const Json &a)->Point {return {a[3],a[4]};};
            auto origin=[&](const Json &a)->const Json* {
                for (const auto &old:previous) if (old[0]==a[0]) return &old;
                return nullptr;
            };
            for (size_t i=0;i<actors.size();++i) {
                const auto *start=origin(actors[i]);
                const auto to=position(actors[i]),from=start?position(*start):to;
                // An incoming worker can run at 2.4 m/s for all 33.5 ms,
                // including a step that starts or ends at a clip transition.
                const bool running=actors[i][2]=="run" || (start && (*start)[2]=="run");
                const double limit=running ? 2.4*.0335+1e-4 : .06;
                if (std::hypot(to[0]-from[0],to[1]-from[1])>limit)
                    throw std::runtime_error("Teleported after awakening");
                for (size_t j=0;j<i;++j) {
                    const auto *other=origin(actors[j]);
                    const auto q=position(actors[j]);
                    if (!start || !other) {
                        gap=std::min(gap,std::hypot(to[0]-q[0],to[1]-q[1]));
                        continue;
                    }
                    const auto b=position(*other);
                    const double x=from[0]-b[0], z=from[1]-b[1];
                    const double dx=to[0]-q[0]-x, dz=to[1]-q[1]-z;
                    const double sq=dx*dx+dz*dz;
                    const double t=sq>0 ? std::clamp(-(x*dx+z*dz)/sq,0.,1.) : 0.;
                    gap=std::min(gap,std::hypot(x+t*dx,z+t*dz));
                }
            }
            previous=actors;
        }
        const auto end=action.save();
        if (previous.size()!=4 || gap<.56-1e-8 || end.at("elapsed")!=8.04 ||
            end.at("awakenings").at("total")!=1 || !end.at("tasks").empty())
            throw std::runtime_error("Interrupted route after awakening, gap="+std::to_string(gap));
        std::cout<<"Admission at 4.02 s, restore="<<restore<<", four workers at 8.04 s, swept gap="<<gap<<"\n";
    }
    auto &crop=scene.at("plants").front();
    crop["attackHitPoints"]=4;
    crop["attackHits"]=1;
    Json paid;
    for (int pass:{0,1,2}) {
        Replay replay;
        replay.start(scene);
        if (replay.send(cast).at("note")!="rejected") throw std::runtime_error("Awakening during hiring");
        replay.send(order);
        if (!pass) paid=replay.save();
        int tick=0;
        auto move=[&] { replay.send({{"action","advance"},{"requestId",++tick},{"seconds",.25}}); };
        const char *status=pass?"acting":"walking";
        Json before;
        for (;tick<400;) {
            move();
            before=replay.save();
            if (std::any_of(before.at("workers").begin(),before.at("workers").end(),
                [&](const Json &w){return w.at("status")==status && present(w,"taskId");})) break;
        }
        if (tick>=400) throw std::runtime_error("No service to interrupt");
        if (pass==2) replay.start(before);
        const Json bad=replay.send({{"action","bless"},{"targetId",scene.at("structures").front().at("id")}});
        if (bad.at("note")!="rejected" || bad.at("defense").at("canBless")!=true)
            throw std::runtime_error("Invalid blessing consumed charge");
        const auto &terms=bad.at("defense").at("blessingTerms");
        if (terms.at("growth")!=20 || terms.at("harvest")!=20 ||
            terms.at("wall")!=25 || terms.at("neighbor")!=10)
            throw std::runtime_error("Missing or incorrect blessing preview");
        const auto power=pass?"multiply":"growth";
        if (replay.send({{"action",power},{"targetId",id}}).at("note")!="") throw std::runtime_error("No boost");
        const Json activated=replay.send(cast);
        blessingLightClock();
        const auto &light=activated.at("defense").at("effects").front();
        if (light.size()!=9 || light.at(6)!=id || light.at(7)<.2 || light.at(8)!=0)
            throw std::runtime_error("Light before awakening pulse");
        if (activated.at("defense").contains("blessingTerms")) throw std::runtime_error("Spent preview retained");
        if (activated.at("note")!="" || activated.at("defense").at("canBless")!=false ||
            activated.at("defense").at("effects").front().at(0)!="blessing")
            throw std::runtime_error("Missing blessing effect");
        if (replay.send(cast).at("note")!="rejected") throw std::runtime_error("Repeat blessing");
        const Json saved=replay.save();
        const Json &p=saved.at("plants").front();
        if (saved.at("awakenings").at("total")!=1 || saved.at("awakenings").at("progress")!=0 ||
            saved.at("ledger")!=before.at("ledger") || !saved.at("tasks").empty() ||
            !saved.at("spells").empty() || p.at("attackHits")!=.5 || present(p,"multiplyPower") ||
            p.at("blessing").at("ordinal")!=1) throw std::runtime_error("Awakening settlement");
        for (const auto &w:saved.at("workers"))
            if (present(w,"taskId") || w.at("status")=="acting") throw std::runtime_error("Orphan task");
        move();
        replay.start(saved);
        move();
        if (replay.save().at("plants").front()!=p) throw std::runtime_error("Active crop service after blessing");
        auto invalid=saved;
        for (const auto &badTotal:Json::array({2,1.5,4294967297LL,nullptr})) {
            invalid.at("awakenings")["total"]=badTotal;
            bool rejected=false;
            try { replay.start(invalid); } catch (const std::invalid_argument &) {rejected=true;}
            if (!rejected) throw std::runtime_error("Inconsistent source count");
        }
    }
    // Price the aura on the original crop before applying the profile bonus.
    for (int n=0;n<=4;++n) {
        auto plot=paid;
        auto &plants=plot.at("plants");
        plot["tasks"]=Json::array();
        plot["awakenings"]["total"]=n;
        plot["awakenings"]["progress"]=0;
        for (int i=0;i<n;++i) {
            Json source=plants.front();
            source["id"]="plant-"+std::to_string(500+i);
            source["x"]=source.at("x").get<double>()+(i%2?1:-1)*(i<2?2.05:.75);
            source["blessing"]={{"version",1},{"ordinal",i+1},{"day",1},{"at",0}};
            source["attackHitPoints"]=2;
            plants.push_back(source);
        }
        auto &p=plants.front();
        p.at("water").front()["status"]="done";
        const int percent=n==0?0:n==1?20:n==2?30:35;
        Fertility index;
        grow(plot,10.,index);
        if (std::abs(p.at("growth").get<double>()-(10.+percent*.1))>1e-8)
            throw std::runtime_error("Passive growth");
        // The permanent effect increases growth without spending the
        // agricultural spell's finite bonus for this crop.
        if (power::cast(plot,"growth",p.at("id"),"growth-aura")!="")
            throw std::runtime_error("Cannot combine temporary and permanent benefits");
        const auto &spell=plot.at("spells").front();
        const double boost=.5*spell.at("power").at("intensity").get<double>();
        grow(plot,1.,index);
        if (std::abs(spell.at("growthSecondsAdded").get<double>()-boost)>1e-8 ||
            std::abs(p.at("growth").get<double>()-(11.+percent*.11+boost))>1e-8)
            throw std::runtime_error("Double charged passive growth");
        power::elapse(plot,30.);
        p["growth"]=duration(p.at("species"));
        p["harvestRequested"]=true;
        auto &w=plot.at("workers").front();
        reap(plot,w,p,index);
        auto &crate=plot.at("crates").back();
        checkBlessings(plot);
        const auto base=model::cropSpec(p.at("species")).value;
        const auto bonus=base*percent/100;
        const auto male=model::library(w.at("profile").get_ref<const std::string &>()).bonus;
        const auto &value=crate.at("value");
        if (positiveInteger(value.at("n"))*5!=positiveInteger(value.at("d"))*(base*(male?6:5)+5*bonus) ||
            crate.value("blessingPercent",0)!=percent || (n && crate.at("blessingSourceIds").size()!=size_t(n)))
            throw std::runtime_error("Incorrect blessing share");
        if (!n) continue;
        if (n==1) {
            auto broken=plot;
            broken.at("plants").at(1)["x"]=1e30;
            bool rejected=false;
            try { Fertility{}.refresh(broken); } catch (const std::invalid_argument &) {rejected=true;}
            if (!rejected) throw std::runtime_error("Invalid grid cell");
        }
        // A crate on the road keeps the price agreed at harvest, even when
        // the source is lost and no longer affects the next planting.
        const auto settled=crate;
        plot.at("awakenings")["destroyed"]=n;
        for (size_t i=1;i<plants.size();++i) {
            plants.at(i).erase("blessing");
            plants.at(i)["alive"]=false;
        }
        index.refresh(plot);
        checkBlessings(plot);
        if (!index.neighbors(p).empty() || settled!=crate)
            throw std::runtime_error("Stale influence after loss");
        crate["blessingBonus"]["n"]="999";
        bool rejected=false;
        try { checkBlessings(plot); } catch (const std::invalid_argument &) {rejected=true;}
        if (!rejected) throw std::runtime_error("Altered blessing share");
    }
    std::cout<<"Blessing: walking, acting, resumed gesture, 0/20/30/35/35% and checkpoint controls\n";
}
} // namespace wild::campaign::test
