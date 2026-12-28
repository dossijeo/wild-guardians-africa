#pragma once
#include "expansion.h"
#include "native-slot.h"
#include "shift.h"
#include <iostream>

namespace wild::campaign::test {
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
    auto hire=run.send({{"action","extra"},{"crew",{1,0,0,0}}});
    require(hire.at("workers")==1,"No worker after expansion");
    auto step=run.send({{"action","advance"},{"requestId",1},{"seconds",1.}});
    require(step.at("time")>4.,"Frozen expanded campaign");
    std::cout<<"Expansion: 3 villages, 4 reloads, price "<<third<<"\n";
}
} // namespace wild::campaign::test
