#pragma once
#include "harvest.h"
#include <algorithm>
#include <iostream>

namespace wild::campaign::test {
// Replay the last tick of a normal night twice. The first run is untouched.
// For the boundary replay only, start one point short and let the recorded
// harvest, defense and settlement supply the final point.
template<class Replay> void chargeAtDawn(nlohmann::json before) {
    using Json=nlohmann::json;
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
    const auto saved=replay.save();
    const auto restored=replay.start(saved);
    const auto repeated=replay.send(cast);
    const auto final=replay.save();
    if (restored.at("energy")!=0 || restored.at("defense").at("canBless")!=false ||
        cues(restored) || cues(repeated) || repeated.at("note")!="rejected" ||
        final.at("commandIds").size()!=ready.at("commandIds").size()+1 ||
        final.at("commandIds")!=saved.at("commandIds") || final.at("awakenings").at("total")!=1 ||
        final.at("plants")!=saved.at("plants") || final.at("ledger")!=ready.at("ledger"))
        throw std::runtime_error("Repeated awakening after reopening");
    std::cout<<"Awakening at dawn: 99 -> 100, saved ready, one cast, saved spent, no replay\n";
}

template<class Replay> void blessingControl(nlohmann::json scene,const nlohmann::json &order) {
    using namespace workforce;
    using Json=nlohmann::json;
    const auto id=scene.at("plants").front().at("id");
    const Json cast={{"action","bless"},{"targetId",id}};
    scene.at("awakenings")["progress"]=100;
    scene["dayPlan"]={{"at",250},{"done",true}};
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
        const auto power=pass?"multiply":"growth";
        if (replay.send({{"action",power},{"targetId",id}}).at("note")!="") throw std::runtime_error("No boost");
        const Json activated=replay.send(cast);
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
