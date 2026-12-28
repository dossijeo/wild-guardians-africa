#pragma once
#include "expansion.h"
#include "placement.h"
#include "dawn.h"
#include "native-slot.h"
#include "shift.h"
#include <iostream>

namespace wild::campaign::test {
// Start a normal hiring window over the three purchased sites. The clock
// and initial balance are fixtures, all jobs and movements belong to the session.
template<class Replay> void villageShift(Replay &run,nlohmann::json *exports) {
    using Json=nlohmann::json;
    auto require=[](bool pass,const char *reason) {
        if (!pass) throw std::runtime_error(reason);
    };
    const Json initial=run.save();
    const auto &village=initial.at("villages").at(1);
    require(run.send({{"action","center"},{"x",53.},{"z",-31.}}).at("note")=="rejected" &&
            run.save().at("ledger")==initial.at("ledger"),"Center blocked village entry");
    require(run.send({{"action","center"},{"x",53.},{"z",-37.}}).at("note")=="","Remote center placement");
    Json farm=run.save();
    const auto &center=farm.at("structures").back();
    const auto id=center.at("id");
    require(center.at("villageId")==village.at("id"),"Wrong village for second center");
    require(run.send({{"action","plant"},{"crop",0},{"x",53.5},{"z",-31.}}).at("note")=="","Remote plot placement");
    // A gate here must serve the new village, not the original square.
    const double x=53.5,z=-31.,half=2.15;
    const double corners[][2]={{x-half,z-half},{x+half,z-half},{x+half,z+half},{x-half,z+half}};
    for (size_t i=0;i<4;++i) {
        const auto &a=corners[i],&b=corners[(i+1)%4];
        const auto order=run.send({{"action","wall"},{"material",0},{"startX",a[0]},{"startZ",a[1]},
                                   {"x",b[0]},{"z",b[1]}});
        require(order.at("note")=="","Remote wall placement");
    }
    Json prepared=run.save();
    int gates=0;
    for (const auto &s:prepared.at("structures")) if (s.at("kind")=="wall") {
        require(s.at("villageId")==village.at("id"),"Remote gate belongs to another village");
        if (s.at("gate")==true) ++gates;
    }
    require(gates==1,"Remote gate missing or redundant");
    require(prepared.at("plants").back().at("centerId")==id,"Wrong center for remote crop");
    prepared["day"]=102;
    prepared["time"]=0;
    prepared["elapsed"]=60600;
    prepared["completedNights"]=101;
    dawn::beginShift(prepared,servingCenter);
    run.start(prepared);
    auto hired=run.send({{"action","hire"},{"crew",{2,0,2,0}}});
    require(hired.at("workers")==4,"Multi-village roster");
    const auto before=run.save();
    if (exports) (*exports)["expansion-crew"]=before;
    const auto &crew=before.at("workers");
    int remote=0;
    for (const auto &w:crew) {
        const bool second=w.at("centerId")==id;
        const auto &home=before.at("villages").at(second?1:0);
        require(w.at("villageId")==home.at("id") && w.at("x")==home.at("entry").at("x") &&
                w.at("z")==home.at("entry").at("z"),"Wrong village dispatch");
        if (second) ++remote;
    }
    require(remote>0 && remote<4,"Only one center served");
    auto extra=[&](const Json &target) {
        return run.send({{"action","extra"},{"crew",{1,0,0,0}},{"targetId",target}});
    };
    require(extra("structure-99999").at("note")=="rejected" && run.save().at("ledger")==before.at("ledger"),
            "Missing target charged");
    require(extra(id).at("workers")==5,"Remote additional worker");
    Json charged=run.save();
    const auto &last=charged.at("workers").back();
    require(last.at("centerId")==id && last.at("villageId")==village.at("id") &&
            workforce::coins(charged.at("ledger"))<workforce::coins(before.at("ledger")),"Remote hire misdirected");
    // Keep this test focused on end-of-shift return, not an alarm evacuation.
    charged.at("dayPlan")["done"]=true;
    run.start(charged);
    require(run.save().at("ledger")==charged.at("ledger"),"Double wages on restore");
    for (int i=0;i<1199;++i) {
        auto frame=run.send({{"action","advance"},{"seconds",.25},{"requestId",i+1}});
        if (i==32 || i==152) {
            auto slot=run.save();
            run.start(slot);
            require(run.save().at("ledger")==slot.at("ledger"),"Repeated transaction after reload");
        }
        if (i==239) {
            Json state=run.save();
            for (const auto &p:state.at("plants"))
                require(p.at("water").front().at("status")=="manual","Missed irrigation on remote site");
        }
        if (i<1000 || i%16) continue;
        Json state=run.save();
        int homeCount=0;
        for (const auto &w:state.at("workers")) {
            if (w.at("status")!="home") continue;
            const Json &home=state.at("villages").at(w.at("villageId")==village.at("id")?1:0).at("entry");
            require(w.at("x")==float(home.at("x").get<double>()) && w.at("z")==float(home.at("z").get<double>()),
                    "Worker returned to wrong village");
            ++homeCount;
        }
        if (homeCount==5) {
            require(state.at("crates").size()==2,"Missing harvest");
            for (const auto &crate:state.at("crates")) {
                const auto key="deliver:"+crate.at("id").get<std::string>();
                require(crate.at("delivered")==true && state.at("ledger").at("entries").contains(key),
                        "Missing delivery receipt");
            }
            std::cout<<"Expansion: two farms, "<<remote<<" remote + one extra, all home by "<<frame.at("time")<<std::endl;
            return;
        }
    }
    throw std::runtime_error("Incomplete return to village");
}

template<class Replay>
void expansionControl(nlohmann::json game,nlohmann::json *exports=nullptr) {
    using Json=nlohmann::json;
    auto require=[](bool pass,const char *reason) {
        if (!pass) throw std::runtime_error(reason);
    };
    require(!villagePrice(1) && villagePrice(2)==50000 && !villagePrice(10000),"Village ledger bounds");
    const auto third=villagePrice(3).value_or(0);
    require(third==70000 || third==80000 || third==90000,"Invalid price variant");
    const auto tenth=third==70000 ? 738000 : third==80000 ? 2147000 : 5510000;
    require(villagePrice(10)==tenth,"Village price rounded before exponentiation");
    Replay run;
    game["pauses"]=Json::array();
    game["initialPreparation"]=false;
    game["day"]=101;
    game["hiringPaidDay"]=101;
    game["completedNights"]=100;
    game["time"]=4.;
    game["elapsed"]=60004.;
    game["nightPlan"]=nullptr;
    game["dayPlan"]=nullptr;
    auto ask=[&](double x,double z,bool buy=false) {
        return run.send(Json{{"action",buy?"foundVillage":"previewVillage"},{"culture",game.at("culture")},
            {"x",x},{"z",z}}).at("expansion");
    };
    run.start(game);
    require(ask(120,0,true).at("valid")==false,"Expansion before liberation");
    game["postgame"]=true;
    run.start(game);
    require(ask(120,0,true).at("valid")==false,"Expansion spent unavailable coins");
    workforce::post(game.at("ledger"),"test-profit",200000);
    run.start(game);
    const auto before=run.save();
    if (exports) (*exports)["expansion-start"]=before;
    const auto balance=workforce::coins(before.at("ledger"));
    require(ask(60,0).at("valid")==false && ask(3000,0).at("valid")==false,"Occupied or unloaded site");
    require(run.send({{"action","foundVillage"},{"x",120},{"z",0},{"culture","invalid"}}).at("note")=="rejected",
            "Foreign village accepted");
    for (int ordinal:{2,3}) {
        // Real sites in the reference savanna. No terrain editing or seeding
        // of a favorable nav graph in the test.
        const double x=ordinal==2?53:125, z=ordinal==2?-32:12;
        auto preview=ask(x,z);
        require(preview.at("valid")==true,"No reachable village site");
        require(preview.at("cost")==*villagePrice(ordinal),"Incorrect village quote");
        const auto confirmed=run.save();
        require(confirmed.at("villages").size()==size_t(ordinal-1) &&
                workforce::coins(confirmed.at("ledger"))==balance-(ordinal==2?0:50000),"Preview mutated campaign");
        if (ordinal==2) {
            Json changed=confirmed;
            Json crop=changed.at("plants").front();
            const auto &unit=preview.at("site").at("buildings").front();
            crop["x"]=unit.at("x"); crop["z"]=unit.at("z");
            crop["id"]="plant-"+std::to_string(changed.at("nextId").get<unsigned>());
            changed["nextId"]=changed.at("nextId").get<unsigned>()+1;
            changed.at("plants").push_back(crop);
            run.start(changed);
            require(ask(x,z,true).at("valid")==false && run.save().at("ledger")==confirmed.at("ledger"),
                    "Stale preview authorized purchase");
            run.start(confirmed);
            require(run.send({{"action","extra"},{"crew",{1,0,0,0}}}).at("workers")==1,"Admission before founding");
            auto occupied=run.save();
            auto &w=occupied.at("workers").front();
            w["x"]=unit.at("x");
            w["z"]=unit.at("z");
            run.start(occupied);
            const auto prior=run.save();
            require(ask(x,z).at("valid")==false && ask(x,z,true).at("valid")==false,
                    "Village built over worker");
            const auto unchanged=run.save();
            for (const auto *key:{"workers","ledger","villages","suppressed","nextId"})
                require(unchanged.at(key)==prior.at(key),"Rejected village changed world");
            run.start(confirmed);
            run.send({{"action","extra"},{"crew",{1,0,0,0}}});
            run.send({{"action","advance"},{"seconds",2.}});
            const auto moving=run.save();
            require(moving.at("workers").front().at("status")=="walking","No route during construction");
            require(ask(x,z,true).at("valid")==true,"Unrelated route blocked construction");
            run.start(run.save());
            for (int tick=0;tick<200;++tick) run.send({{"action","advance"},{"seconds",.25}});
            auto watered=run.save();
            require(watered.at("plants").front().at("water").front().at("status")=="manual" &&
                    watered.at("workers").front().at("villageId")==moving.at("workers").front().at("villageId"),
                    "Village purchase lost working shift");
            run.start(confirmed);
        }
        const auto result=ask(x,z,true);
        require(result.at("valid")==true && result.at("site")==preview.at("site"),"Village changed on confirmation");
        require(ask(x,z,true).at("valid")==false,"Village built twice");
        auto saved=run.save();
        require(saved.at("villages").size()==size_t(ordinal) &&
                workforce::coins(saved.at("ledger"))==balance-50000-(ordinal==2?0:third),"Repeated village debit");
        for (int i=0;i<2;++i) {
            const auto view=run.start(saved);
            require(view.at("placed").at("villageLayout").size()==ordinal*game.at("villages")[0].at("buildings").size(),
                    "Missing units after expansion");
            auto copy=run.save();
            for (auto field:{"villages","suppressed","structures","ledger","nextId","elapsed"})
                require(copy.at(field)==saved.at(field),"Expansion state lost");
            require(ask(x,z,true).at("valid")==false,"Lost physical footprint on restore");
            saved=std::move(copy);
        }
    }
    if (exports) (*exports)["expansion-end"]=run.save();
    auto invalid=run.save();
    invalid.at("structures").front()["villageId"]="village-999";
    require(!nativeSlot(invalid),"Dangling village assignment accepted");
    invalid=run.save();
    invalid.at("villages").back()["id"]=invalid.at("villages").front().at("id");
    require(!nativeSlot(invalid),"Duplicate village accepted");
    const auto sites=run.save();
    villageShift(run,exports);
    run.start(sites);
    auto hire=run.send({{"action","extra"},{"crew",{1,0,0,0}}});
    require(hire.at("workers")==1,"No worker after expansion");
    auto step=run.send({{"action","advance"},{"requestId",1},{"seconds",1.}});
    require(step.at("time")>4.,"Frozen expanded campaign");
    std::cout<<"Expansion: 3 villages, 4 reloads, price "<<third<<"\n";
}
} // namespace wild::campaign::test
