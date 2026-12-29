#pragma once
#include "expansion.h"
#include "shift.h"
#include "view.h"
#include <cmath>
#include "world-sites.h"
#include <iostream>

extern "C" int nav_intent_route_reservation_count();

namespace wild::campaign::test {
// A remote rebuild during another village's shift must not reset that
// crew's current lease or replay the gesture they have already started.
template<class Replay>
void parallelShift(Replay &run,nlohmann::json shift,std::int64_t income) {
    using Json=nlohmann::json;
    auto require=[](bool pass,const char *reason) {
        if (!pass) throw std::runtime_error(std::string("Concurrent farms: ")+reason);
    };
    // Use the entire daily contract for the approach from across the map.
    shift.at("dayPlan")["done"]=true;
    run.start(shift);
    const auto &supplier=shift.at("structures").back();
    const double x=supplier.at("x"),z=supplier.at("z");
    bool placed=false;
    for (double d:{4.,-4.,6.,-6.}) {
        if (run.send({{"action","plant"},{"x",x+d},{"z",z},{"crop",0}}).at("note")=="") {
            placed=true;
            break;
        }
    }
    require(placed,"missing original field");
    const auto hired=run.save();
    const auto &plot=hired.at("plants").back();
    require(plot.at("centerId")==supplier.at("id"),"incorrect original supplier");
    auto step=[&] {run.send({{"action","advance"},{"seconds",.25}});};
    for (const char *cut:{"walking","acting"}) {
        run.start(hired);
        Json prior;
        for (int tick=0;tick<760;++tick) {
            step();
            prior=run.save();
            const auto &w=prior.at("workers").back();
            if (w.at("status")==cut && workforce::present(w,"taskId") &&
                (w.at("status")!="acting" || w.at("actionRemaining")<6.)) break;
        }
        const auto &w=prior.at("workers").back();
        require(w.at("status")==cut && workforce::present(w,"taskId"),"missed working interval");
        const auto &job=prior.at("tasks").front();
        const int leases=nav_intent_route_reservation_count();
        // Starting work releases the path but keeps the service action.
        const bool active=w.at("status")=="acting" ? (leases==0 && w.at("actionRemaining")>0) : leases==1;
        require(active && job.at("workerId")==w.at("id") && w.at("taskId")==job.at("id") &&
                job.at("targetId")==plot.at("id"),"no exclusive job");
        require(run.send({{"action","center"},{"x",-90.},{"z",22.}}).at("note")=="","rebuild blocked");
        const auto restored=run.save();
        const auto &jobs=restored.at("tasks");
        require(jobs.size()==2 && jobs.front()==job && jobs.back().at("kind")=="crate" &&
                restored.at("workers").back()==w && nav_intent_route_reservation_count()==leases,
                "lost an unrelated reservation");

        // Keep the walk live. The second pass also exercises an in-progress
        // gesture after restoring from the concurrent checkpoint.
        if (w.at("status")=="acting") run.start(restored);
        require(run.send({{"action","extra"},{"crew",{1,0,0,0}},
                          {"targetId",restored.at("structures").back().at("id")}}).at("note")=="",
                "local reinforcement rejected");
        const auto initial=workforce::coins(run.save().at("ledger"));
        Json result;
        for (int tick=0;tick<800;++tick) {
            step();
            if (tick%8!=7) continue;
            result=run.save();
            if (result.at("crates").front().at("delivered")==true &&
                result.at("plants").back().at("water").front().at("status")=="manual") break;
        }
        const auto &crate=result.at("crates").front();
        require(crate.at("delivered")==true &&
                result.at("plants").back().at("water").front().at("status")=="manual" &&
                workforce::coins(result.at("ledger"))-initial==income,"unfinished parallel work");
        step();
        require(run.save().at("ledger")==result.at("ledger"),"duplicate income after delivery");
        std::cout<<"Concurrent farms: "<<cut<<" at "<<prior.at("time")<<" route leases="<<leases<<", watered and delivered by "<<result.at("time")<<"\n";
    }
}

// Two ripe, separate plots on one bank. One available worker. Move the
// last payroll across dawn so the actual service and hiring code builds
// the queue. The manual choice must survive a save before dispatch.
template<class Replay>
void harvestChoice(Replay &run,nlohmann::json night,nlohmann::json *sample) {
    using Json=nlohmann::json;
    auto require=[](bool pass,const char *reason) {
        if (!pass) throw std::runtime_error(std::string("Harvest choice: ")+reason);
    };
    night["crates"]=Json::array();
    auto &buildings=night.at("structures");
    buildings.back().update({{"status","ruined"},{"hp",0},{"transitionMicros",0}});
    auto &plants=night.at("plants");
    plants.front().update({{"alive",true},{"centerId",nullptr},{"harvestRequested",false}});
    Json other=plants.front();
    auto &next=night.at("nextId");
    other["id"]="plant-"+std::to_string(next.get<std::uint64_t>());
    next=next.get<std::uint64_t>()+1;
    other["z"]=19.;
    plants.push_back(other);
    auto &ledger=night.at("ledger");
    auto &grant=ledger.at("entries").at("profit").at("n");
    grant=std::to_string(std::stoll(grant.get<std::string>())+830-workforce::coins(ledger));
    ledger.at("balance")["n"]="830";
    run.start(night);
    auto step=[&] {return run.send({{"action","advance"},{"seconds",.25}});};
    const auto dawn=step();
    require(dawn.at("waitingForCenter")==true && dawn.at("hiring")==false,"premature payroll");
    const Json crew={{"action","hire"},{"crew",{0,0,1,0}}};
    require(run.send(crew).at("note")=="rejected","unfunded crew without a center");
    const auto &site=buildings.back();
    require(run.send({{"action","center"},{"x",site.at("x")},{"z",site.at("z")}}).at("note")=="rejected",
            "funded unreachable crops");
    const auto placed=run.send({{"action","center"},{"x",-90.},{"z",22.}});
    require(placed.at("money")==30 && placed.at("hiring")==true,"missing local center");
    const auto staffed=run.send(crew);
    require(staffed.at("money")==0 && staffed.at("hiring")==false,"hire");
    require(staffed.at("defense").at("harvest").size()==2,"unavailable crops");
    auto ready=run.save();
    ready.at("dayPlan")["done"]=true;
    require(ready.at("tasks").size()==2,"unclaimed tasks");
    if (sample) (*sample)["choice"]=ready;
    const auto first=ready.at("tasks").front(),second=ready.at("tasks").back();
    const auto request=Json{{"action","harvest"},{"targetId",second.at("targetId")}};
    for (bool manual:{false,true}) {
        run.start(ready);
        if (manual) {
            const auto sent=run.send(request);
            require(sent.at("note")=="" && sent.at("defense").at("harvest").size()==1,"missing choice");
            const auto snapshot=run.save();
            require(snapshot.at("tasks").size()==2 && snapshot.at("ledger")==ready.at("ledger"),"duplicate work");
            run.start(snapshot);
        }
        Json world;
        for (int i=0;i<120;++i) {
            step();
            world=run.save();
            if (workforce::present(world.at("workers").back(),"taskId")) break;
        }
        auto task=world.at("workers").back().at("taskId");
        require(task==(manual?second:first).at("id"),"incorrect dispatch");
        if (!manual) continue;
        run.send({{"action","harvest"},{"targetId",first.at("targetId")}});
        step();
        require(run.save().at("workers").back().at("taskId")==task,"displaced active worker");
        for (int i=0;i<350;++i) {
            if (step().at("money")>=28) break;
        }
        const auto settled=run.save();
        require(settled.at("tasks").empty() && workforce::coins(settled.at("ledger"))==28,"settlement");
        run.start(settled);
        require(step().at("money")==28,"repeated settlement");
    }
    std::cout<<"Harvest choice: 2 plots, priority restored, active trip retained, 2 deliveries\n";
}

// Start the same real two-bank snapshot just before dawn with a balanced
// test endowment. Gross cash, a reachable seed and a stranded box differ.
template<class Replay>
void startupBudget(Replay &run,const nlohmann::json &night) {
    using Json=nlohmann::json;
    auto require=[](bool pass,const char *reason) {
        if (!pass) throw std::runtime_error(std::string("Dawn budget: ")+reason);
    };
    struct Case { int money; bool crate; bool noCenter=false,reachable=false; };
    constexpr Case cases[]={{29,true},{30,true},{34,true},{35,true},{30,false},{35,false},
                     {59,false},{60,false},{64,false},{65,false},{65,true},{80,false},{60,true,false,true},{829,true},{830,true},{859,true},{860,true},
                     {829,true,true},{830,true,true},{834,true,true},{835,true,true},{834,false,true},{835,false,true},{30,true,false,true}};
    for (Case test:cases) {
        auto slot=night;
        if (!test.crate) slot["crates"]=Json::array();
        if (test.noCenter)
            slot.at("structures").back().update({{"status","ruined"},{"hp",0},{"transitionMicros",0}});
        if (test.reachable) {
            const auto &s=slot.at("structures").back();
            slot.at("crates").front().update({{"x",s.at("x").get<double>()-6},{"z",s.at("z")}});
        }
        auto &ledger=slot.at("ledger");
        auto &grant=ledger.at("entries").at("profit").at("n");
        grant=std::to_string(std::stoll(grant.get<std::string>())+test.money-workforce::coins(ledger));
        ledger.at("balance")["n"]=std::to_string(test.money);
        run.start(slot);
        auto day=run.send({{"action","advance"},{"seconds",.25}});
        require(day.at("day")==102,"calendar stopped");
        const int startup=test.noCenter?(test.crate?800:805):(test.reachable?0:5);
        if (test.money<30+startup) {
            require(day.at("result")=="defeat" && day.at("hiring")==false,"unavailable crop counted");
            continue;
        }
        if (test.noCenter) {
            require(day.at("waitingForCenter")==true && day.at("hiring")==false &&
                    !day.contains("hiringReserve"),"payroll before center");
            const Json hire={{"action","hire"},{"crew",{0,0,1,0}}};
            const auto rejected=run.send(hire);
            require(rejected.at("note")=="rejected" && rejected.at("money")==test.money,
                    "payroll without center");
            if (test.crate) {
                const auto before=run.save();
                const auto &site=slot.at("structures").back();
                const auto x=site.at("x").get<double>(),z=site.at("z").get<double>();
                const auto remote=run.send({{"action","center"},{"x",x},{"z",z}});
                const auto after=run.save();
                if (test.money>=835) {
                    require(remote.at("note")=="" && remote.at("money")==35 && remote.at("hiring")==true && remote.at("hiringReserve")==5 && after.at("tasks").empty() &&
                            after.at("crates").front().at("centerId").is_null(),"wrong bank with seed budget");
                    const auto paid=run.send(hire);
                    require(paid.at("money")==5 && paid.at("hiring")==false,"missing remote payroll");
                    const auto planted=run.send({{"action","plant"},{"crop",0},{"x",x-6},{"z",z}});
                    require(planted.at("note")=="" && planted.at("money")==0,"lost seed on other bank");
                    continue;
                }
                require(remote.at("note")=="rejected" && remote.at("money")==test.money,
                        "unreachable crate consumed last funds");
                for (auto key:{"ledger","structures","tasks","workers","crates","suppressed","nextId"})
                    require(before.at(key)==after.at(key),"rejected site mutated farm");
                if (test.money==834) run.start(after);
            }
            const auto r=run.send({{"action","center"},{"x",-90.},{"z",22.}});
            require(r.at("note")=="" && r.at("money")==test.money-800 && r.at("hiring")==true && r.at("hiringReserve")==startup-800,"missing first center");
            const auto paid=run.send(hire);
            require(paid.at("hiring")==false && paid.at("money")==test.money-830,"missing local payroll");
            if (test.crate) require(run.save().at("tasks").size()==1,"missing restored pickup");
            else {
                const auto p=run.send({{"action","plant"},{"crop",0},{"x",-87.},{"z",25.}});
                require(p.at("note")=="" && p.at("money")==0,"missing first seed after center");
            }
            continue;
        }
        require(day.at("hiring")==true && day.at("hiringReserve")==startup,"wrong start budget");
        require(day.at("suggestPlanting")==false,"planting hint during hiring");
        if (test.money==35) {
            const auto resumed=run.start(run.save());
            require(resumed.at("hiringReserve")==5,"lost seed on reload");
        }
        if (!test.crate && test.money>=59 && test.money<=65) {
            const auto open=run.save();
            const auto both=run.send({{"action","hire"},{"crew",{0,0,1,1}}});
            require((both.at("hiring")==false)==(test.money==65) &&
                    both.at("money")==test.money-(test.money==65?60:0),"daily payroll threshold");
            run.start(open);
        }
        const auto paid=run.send({{"action","hire"},{"crew",{0,0,1,0}}});
        require(paid.at("hiring")==false && paid.at("money")==test.money-30,"minimum hire failed");
        if (test.money<35)
            require(paid.at("suggestPlanting")==false,"planting hint without center or seed funds");
        else if (!test.crate && test.money==35)
            require(paid.at("suggestPlanting")==true,"missing last affordable seed hint");
        if ((!test.crate && test.money>=59 && test.money<=80) || (test.reachable && test.money==60)) {
            const auto before=run.save();
            const auto &s=slot.at("structures").back();
            const double x=s.at("x"),z=s.at("z");
            const Json extra={{"action","extra"},{"crew",{0,0,0,1}},{"targetId",s.at("id")}};
            if (test.money==80) {
                bool built=false;
                for (int j=0;j<12 && !built;++j) {
                    const auto wall=run.send({{"action","wall"},{"startX",x-2},{"x",x+2},
                                              {"startZ",z+3+j},{"z",z+3+j},{"material",0}});
                    built=wall.at("note")=="";
                }
                require(built && run.start(run.save()).at("defense").at("extraReserve")==0,"missing wall credit");
                const auto added=run.send(extra);
                require(added.at("note")=="" && added.at("money")==0,"refundable wall ignored");
                const auto target=added.at("defense").at("removals")[0][0];
                require(run.send({{"action","removeWall"},{"targetId",target}}).at("money")==10,"refund unavailable");
                require(run.send({{"action","plant"},{"crop",0},{"x",x-6},{"z",z}}).at("money")==5,
                        "refund cannot pay for seed");
                continue;
            } else {
                const auto restored=run.start(before);
                require(restored.at("defense").at("extraReserve")==startup,"reserve lost on reopen");
                const auto added=run.send(extra);
                const bool accepted=test.money==65 || test.reachable;
                require((added.at("note")=="")==accepted &&
                        added.at("money")==test.money-(accepted?60:30),"split payroll bypass");
                const auto after=run.save();
                if (!accepted) for (auto key:{"ledger","workers","tasks","nextId"})
                    require(before.at(key)==after.at(key),"denied reinforcement changed shift");
                if (!test.reachable)
                    require(run.send({{"action","plant"},{"crop",0},{"x",x-6},{"z",z}}).at("note")=="",
                            "seed lost after split hire");
            }
            run.start(before);
        }
        if (test.crate && !test.reachable)
            require(paid.at("defense").value("unservedCrate",false)==(test.money>=860),"unaffordable hint");
        if (test.reachable) {
            require(run.save().at("tasks").size()==1,"lost a reachable pickup");
        } else if (test.money>=829) {
            const auto r=run.send({{"action","center"},{"x",-90.},{"z",22.}});
            const bool bought=test.money>=860;
            require((r.at("note")=="")==bought && r.at("money")==test.money-30-(bought?800:0),
                    "optional center spent the reserve");
        } else {
            const auto &s=slot.at("structures").back();
            const auto x=s.at("x").get<double>(),z=s.at("z").get<double>();
            const auto seed=run.send({{"action","plant"},{"crop",0},{"x",x-6},{"z",z}});
            require(seed.at("note")=="" && seed.at("money")==test.money-35,"could not start farming");
            const auto repeat=run.send({{"action","plant"},{"crop",0},{"x",x-4},{"z",z}});
            require(repeat.at("note")=="rejected" && repeat.at("money")==test.money-35,
                    "second seed spent the reserve");
        }
    }
    std::cout<<"Startup budget: 24 canyon cases with accessible, stranded and missing produce\n";
}

// Start the alarm on a real carrying frame. The prepared target order and
// health ensure the local center falls while the distant one survives.
template<class Replay>
void lostSupplier(Replay &run,nlohmann::json cargo,nlohmann::json *sample) {
    using Json=nlohmann::json;
    auto check=[](bool pass,const char *reason) {
        if (!pass) throw std::runtime_error(std::string("Isolated cargo: ")+reason);
    };
    auto &buildings=cargo.at("structures");
    buildings.front().swap(buildings.back());
    buildings.front()["hp"]=127;
    const auto &carrier=cargo.at("workers").front();
    const auto &box=cargo.at("crates").front();
    const auto receipt="deliver:"+box.at("id").get<std::string>();
    cargo["dayPlan"]={{"at",cargo.at("time")},{"done",false},{"group",Json::array({"warthog"})},
        {"actors",Json::array({Json{{"species","warthog"},{"hits",1}}})}};
    run.start(cargo);
    auto step=[&] {run.send({{"action","advance"},{"seconds",.25}});};
    step();
    Json state=run.save();
    const auto &drop=state.at("crates").front();
    check(state.at("time")==cargo.at("time") && state.at("wildEncounter").at("focus")==buildings.front().at("id") &&
          !workforce::present(drop,"carrierId") && drop.at("x")==carrier.at("x") && drop.at("z")==carrier.at("z"),
          "drop at alarm");
    if (sample) (*sample)["alarm"]=state;
    run.start(state);
    for (int i=0;i<240 && workforce::present(state,"raid");++i) {
        step();
        state=run.save();
    }
    check(!workforce::present(state,"raid") && state.at("structures").front().at("status")=="ruined" &&
          state.at("structures").back().at("status")=="intact","local collapse");
    for (int i=0;i<2;++i) {
        const auto restored=run.start(state);
        check(restored.at("defense").value("unservedCrate",false),"missing local center hint");
        for (int j=0;j<20;++j) step();
        state=run.save();
        const auto &c=state.at("crates").front();
        const auto &w=state.at("workers").front();
        check(!workforce::present(c,"carrierId") && !workforce::present(c,"centerId") &&
              !workforce::present(c,"delivered") && c.at("x")==carrier.at("x") && c.at("z")==carrier.at("z") &&
              state.at("tasks").empty() && w.at("status")=="home" && w.at("displacedDay")==state.at("day") &&
              state.at("ledger")==cargo.at("ledger"),"assigned to unreachable supplier");
    }
    const Json stranded=state;
    if (sample) (*sample)["stranded"]=stranded;
    const auto built=run.send({{"action","center"},{"x",-90.},{"z",22.}});
    check(built.at("note")=="" && !built.at("defense").contains("unservedCrate"),"rebuild or hint reset");
    state=run.save();
    const auto owner=state.at("structures").back().at("id");
    check(state.at("tasks").size()==1 && state.at("tasks").front().at("centerId")==owner &&
          state.at("workers").front().at("centerId")==owner && state.at("crates").front().at("centerId")==owner,
          "local pickup not restored");
    const auto balance=workforce::coins(state.at("ledger"));
    run.start(state);
    for (int i=0;i<200;++i) step();
    state=run.save();
    const auto income=workforce::coins(state.at("ledger"))-balance;
    if (sample) (*sample)["income"]=income;
    check(state.at("crates").front().at("delivered")==true && income>0 &&
          state.at("ledger").at("entries").at(receipt).at("n")==std::to_string(income),"delivery missing or repeated");
    run.start(state);
    step();
    check(run.save().at("ledger")==state.at("ledger"),"replayed payment");

    // Skip the rest of the night in a separate fixture with no further raid.
    // The following payroll must not resurrect the unreachable pickup.
    state=stranded;
    state["time"]=599.875;
    state["elapsed"]=60599.875;
    state["nightPlan"]={{"at",360},{"done",true}};
    run.start(state);
    step();
    check(run.save().at("day")==102,"missed dawn");
    run.send({{"action","hire"},{"crew",{1,0,0,0}}});
    const auto shift=run.save();
    check(shift.at("hiringPaidDay")==102 && shift.at("tasks").empty() &&
          !workforce::present(shift.at("crates").front(),"centerId"),"payroll reassigned stranded cargo");
    parallelShift(run,shift,income);
    startupBudget(run,state);
    harvestChoice(run,state,sample);
    std::cout<<"Independent farm: drop, loss, 2 reloads, replacement +"<<income<<", stranded through hiring\n";
}

// Compare the daily assignment with the individual routes already checked
// at sowing. If one bank loses its center, only its own plots go unserved.
template<class Replay>
void fieldService(Replay &run,const nlohmann::json &farm) {
    run.start(farm);
    for (const auto &s:farm.at("structures")) {
        const double x=s.at("x"),z=s.at("z");
        int count=0;
        for (int r=2;r<=10 && count<16;++r)
            for (int i=-r;i<=r && count<16;++i)
                for (int j=-r;j<=r && count<16;++j) {
                    if (std::max(std::abs(i),std::abs(j))!=r) continue;
                    if (run.send({{"action","plant"},{"x",x+1.5*i},{"z",z+1.5*j},{"crop",0}}).at("note")=="")
                        ++count;
                }
        if (count!=16) throw std::runtime_error("Missing field on canyon bank");
    }
    auto field=run.save();
    field.update({{"time",599.875},{"elapsed",60599.875},{"nightPlan",{{"at",360},{"done",true}}}});
    for (bool lost:{false,true}) {
        auto &center=field.at("structures").back();
        if (lost) center.update({{"status","ruined"},{"hp",0},{"transitionMicros",0}});
        run.start(field);
        run.send({{"action","advance"},{"seconds",.25}});
        const auto day=run.save();
        int served=0;
        for (size_t i=0;i<32;++i) {
            const auto &p=day.at("plants").at(i);
            const auto &old=field.at("plants").at(i);
            const bool local=lost && old.at("centerId")==center.at("id");
            if (old.at("id")!=p.at("id") || (local ? !p.at("centerId").is_null() : p.at("centerId")!=old.at("centerId")))
                throw std::runtime_error("Wrong service at dawn");
            if (!local) ++served;
        }
        if (day.at("day")!=102 || served!=(lost?16:32) || day.at("tasks").size()!=size_t(served))
            throw std::runtime_error("Incomplete daily assignments");
    }
    run.start(farm);
    std::cout<<"Field service: 32 assigned, 16 after local collapse\n";
}

// Clicks are relative to the accepted village entry, including shoreline corrections.
struct FarmLayout { int centerX,centerZ,seedX,seedZ; };
template<class Replay>
void independentShift(Replay &run,const nlohmann::json &settled,FarmLayout layout,bool isolated,nlohmann::json *sample) {
    using Json=nlohmann::json;
    auto check=[](bool ok,const char *reason) {
        if (!ok) throw std::runtime_error(std::string("Local shift: ")+reason);
    };
    const auto &village=settled.at("villages").back();
    const double ex=village.at("entry").at("x"),ez=village.at("entry").at("z");
    const Json sow={{"action","plant"},{"crop",0},{"x",ex+layout.seedX},{"z",ez+layout.seedZ}};
    if (isolated) {
        check(run.send(sow).at("note")=="rejected","accepted field across impassable terrain");
        const Json rejected=run.save();
        for (auto k:{"ledger","tasks","plants","nextId","structures"})
            check(rejected.at(k)==settled.at(k),"failed order changed the world");
    }
    check(run.send({{"action","center"},{"x",ex+layout.centerX},{"z",ez+layout.centerZ}}).at("note")=="","center rejected");
    const Json farm=run.save();
    const auto &center=farm.at("structures").back();
    check(center.at("villageId")==village.at("id"),"wrong supplier");
    const auto offers=run.send({{"action","save"}}).at("defense").at("staffCenters");
    check(offers.size()==2 && offers.back().at(0)==center.at("id") &&
          offers.back().at(1)==center.at("x") && offers.back().at(2)==center.at("z"),"missing staffing destination");
    for (size_t i=0;i<std::size(workforce::model::crops);++i) {
        const auto opened=run.start(farm);
        const auto &prices=opened.at("defense").at("seedPrices");
        check(prices.size()==std::size(workforce::model::crops),"incomplete seed prices");
        auto selected=sow;
        selected["crop"]=i;
        const auto bought=run.send(selected);
        check(bought.at("note")=="" && bought.at("money").template get<int>()+prices.at(i).template get<int>()==
              opened.at("money").template get<int>() &&
              run.save().at("plants").back().at("species")==workforce::model::crops[i].species,
              "displayed seed price or species differs from actual purchase");
    }
    run.start(farm);
    if (isolated) fieldService(run,farm);
    check(run.send(sow).at("note")=="","local seed rejected");
    check(run.send({{"action","extra"},{"crew",{1,0,0,0}},{"targetId",center.at("id")}}).at("workers")==1,
          "local reinforcement rejected");
    const Json hired=run.save();
    check(hired.at("workers").front().at("villageId")==village.at("id") &&
          hired.at("plants").front().at("centerId")==center.at("id"),"wrong dispatch");
    const auto balance=workforce::coins(hired.at("ledger"));
    Json carried;
    for (int step=1;step<=1180;++step) {
        run.send({{"action","advance"},{"seconds",.25},{"requestId",step}});
        if (step!=32 && step!=240 && (step<600 || step>850 || !carried.is_null()) && step!=1180) continue;
        Json slot=run.save();
        const auto &w=slot.at("workers").front();
        if (step==240) check(slot.at("plants").front().at("water").front().at("status")=="manual","missed irrigation");
        if (step>=600 && step<=850) {
            if (w.at("status")!="carrying") continue;
            carried=slot;
        }
        run.start(slot);
        check(run.save().at("ledger")==slot.at("ledger"),"repeated transaction after reload");
        if (step==1180) {
            const auto &door=village.at("entry");
            // The navigation endpoint is stored in the physical body's float coordinates.
            // A shoreline adjustment can give the village entry more precision than that.
            check(w.at("status")=="home" && w.at("villageId")==village.at("id"),"wrong home village");
            for (auto axis:{"x","z"})
                check(w.at(axis).get<float>()==door.at(axis).get<float>(),"wrong return position");
            check(!carried.is_null() && slot.at("crates").size()==1,"missing harvest or carry");
            const auto &crate=slot.at("crates").front();
            const auto key="deliver:"+crate.at("id").get<std::string>();
            const auto earned=workforce::coins(slot.at("ledger"))-balance;
            check(crate.at("delivered")==true && crate.at("centerId")==center.at("id") && earned>0 &&
                  slot.at("ledger").at("entries").at(key).at("n")==std::to_string(earned),"invalid settlement");
            std::cout<<"Independent shift: delivery +"<<earned<<", saved carrying, home at "<<slot.at("time")<<"\n";
        }
    }
    if (isolated) lostSupplier(run,std::move(carried),sample);
}

// Give a real first center the resources and calendar of postgame. No
// injected navigation data, preapproved site or bypass of the purchase.
template<class Replay>
void expansionTerrain(nlohmann::json *samples=nullptr) {
    using Json=nlohmann::json;
    struct Request { int biome,culture; double x,z; bool adjust; FarmLayout local; bool isolated=false; };
    constexpr FarmLayout west{-3,4,0,7},east{3,4,7,0};
    const Request cases[]={
        {0,0,108,24,false,west},{1,0,12,24,true,west},
        {2,1,34,-2,false,{-10,-12,-14,-8}},{2,2,79,-17,false,east},
        {3,2,24,84,true,east},{4,0,-87,18,false,west,true},{5,0,72,48,false,west}
    };
    for (auto [biome,culture,x,z,adjust,layout,isolated]:cases) {
        Replay run;
        Json initial=Json::parse(worldSites[biome][culture]);
        const auto label=initial.at("biome").get<std::string>()+"/"+initial.at("culture").get<std::string>();
        auto check=[&](bool ok,const char *reason) {
            if (!ok) throw std::runtime_error(label+": "+reason);
        };
        run.start(initial);
        check(run.send({{"action","recommended"}}).at("center")==true,"missing work center");
        Json state=run.save();
        state.update({{"initialPreparation",false},{"postgame",true},{"day",101},{"hiringPaidDay",101},
            {"completedNights",100},{"time",4.},{"elapsed",60004.},{"pauses",Json::array()},
            {"nightPlan",nullptr},{"dayPlan",nullptr}});
        workforce::post(state.at("ledger"),"profit",200000);
        run.start(state);
        const auto before=run.save();
        auto request=[&](bool confirm,double px,double pz) -> Json {
            const auto response=run.send(Json{{"action",confirm?"foundVillage":"previewVillage"},
                {"culture",initial.at("culture")},{"x",px},{"z",pz}});
            const auto &answer=response.at("expansion");
            if (!confirm && answer.at("valid")==true) {
                const auto &offer=response.at("defense").at("settlement");
                const auto &quote=offer.at("quote");
                check(offer.at("culture")==initial.at("culture") && offer.at("cost")==answer.at("cost") &&
                      quote.at("x")==px && quote.at("z")==pz && quote.at("affordable")==answer.at("affordable") &&
                      quote.at("buildings").size()==answer.at("site").at("buildings").size() &&
                      quote.at("site")[0]==answer.at("site").at("x") && quote.at("site")[1]==answer.at("site").at("z"),
                      "preview does not match settlement");
            }
            return answer;
        };
        auto unchanged=[&](const Json &a,const Json &b) {
            for (auto key:{"villages","ledger","structures","workers","suppressed","nextId","elapsed","time"})
                check(a.at(key)==b.at(key),key);
        };
        if (isolated) {
            check(run.send({{"action","plant"},{"crop",0},{"x",-87.},{"z",25.}}).at("note")=="rejected",
                  "charged for an inaccessible field before expansion");
            unchanged(before,run.save());
        }
        const Json plan=request(false,x,z);
        if (samples) samples->push_back({{"snapshot",before},{"x",x},{"z",z},{"plan",plan}});
        check(plan.at("valid")==true && plan.at("affordable")==true,"preview rejected");
        if (isolated) check(plan.at("needsCenter")==true,"unserved village omitted from quote");
        const auto &site=plan.at("site");
        const double px=site.at("x"),pz=site.at("z");
        const auto &units=site.at("buildings");
        // Compare with a separately generated compact reference, not with
        // the proposal itself or with the original riverbank layout.
        const Json reference=Json::parse(worldSites[0][culture]).at("villages").front();
        const double ox=reference.at("x"),oz=reference.at("z");
        const auto &design=reference.at("buildings");
        check(units.size()==design.size(),"model count");
        double minX=0,maxX=0,minZ=0,maxZ=0;
        for (size_t i=0;i<units.size();++i) {
            const auto &built=units[i], &local=design[i];
            check(!built.contains("yaw") && built.at("key")==local.at("key") &&
                std::abs(built.at("x").get<double>()-px-local.at("x").get<double>()+ox)<1e-8 &&
                std::abs(built.at("z").get<double>()-pz-local.at("z").get<double>()+oz)<1e-8,
                "inherited riverbank layout");
            const auto &polygon=built.at("footprint");
            check(polygon.size()==local.at("footprint").size(),"incomplete polygon");
            for (size_t j=0;j<polygon.size();++j) {
                const auto &p=local.at("footprint")[j];
                const double dx=p.at("x").get<double>()-ox,dz=p.at("z").get<double>()-oz;
                check(std::abs(polygon[j].at("x").get<double>()-px-dx)<1e-8 &&
                      std::abs(polygon[j].at("z").get<double>()-pz-dz)<1e-8,"wrong footprint");
                minX=std::min(minX,dx); maxX=std::max(maxX,dx);
                minZ=std::min(minZ,dz); maxZ=std::max(maxZ,dz);
            }
        }
        const double moved=std::hypot(px-x,pz-z);
        check(adjust ? moved>0 && moved<=.2*std::max(maxX-minX,maxZ-minZ)+1e-8 : moved==0,
              "bad correction distance");
        check(request(false,px,pz).at("site")==site,"unstable preview");
        unchanged(before,run.save());
        const auto result=request(true,x,z);
        check(result.at("valid")==true && result.at("site")==site,"purchase differs from preview");
        Json saved=run.save();
        check(saved.at("villages").size()==2 && saved.at("villages").back()==site &&
              workforce::coins(saved.at("ledger"))==workforce::coins(before.at("ledger"))-50000,"ledger or site");
        for (int pass=0;pass<2;++pass) {
            run.start(saved);
            check(request(true,px,pz).at("valid")==false,"overlapping purchase");
            auto copy=run.save();
            unchanged(saved,copy);
            saved=std::move(copy);
        }
        independentShift(run,saved,layout,isolated,samples?&samples->back():nullptr);
        if (isolated) {
            // Losing the only center must not lock expansion. Repeat without
            // an operational supplier and rebuild on the new plateau.
            auto ruined=before;
            ruined.at("structures").front().update({{"status","ruined"},{"hp",0},{"transitionMicros",0}});
            run.start(ruined);
            check(request(false,x,z).at("needsCenter")==true,"unserved settlement unavailable after collapse");
            check(request(true,x,z).at("valid")==true,"blocked purchase after collapse");
            auto recovered=run.save();
            check(!activeCenter(recovered) && recovered.at("villages").size()==2 &&
                  workforce::coins(recovered.at("ledger"))==workforce::coins(ruined.at("ledger"))-50000,
                  "purchase without a supplier");
            run.start(recovered);
            check(run.send({{"action","center"},{"x",-90.},{"z",22.}}).at("center")==true,
                  "rebuild on new plateau");
            const auto rebuilt=run.save();
            check(rebuilt.at("structures").back().at("villageId")==rebuilt.at("villages").back().at("id"),
                  "rebuilt center supplied across canyon");
            // Even after paying today's crew, a discretionary purchase must
            // leave enough to restore production, or the wage floor if higher.
            for (const bool lost:{false,true}) {
                const int floor=lost?805:30;
                for (int balance:{50029,50030,50804,50805}) {
                    auto night=lost?ruined:before;
                    night.update({{"time",599.875},{"elapsed",60599.875},
                                  {"nightPlan",{{"at",360},{"done",true}}}});
                    auto &ledger=night.at("ledger");
                    auto &grant=ledger.at("entries").at("profit").at("n");
                    grant=std::to_string(std::stoll(grant.template get<std::string>())+balance+30-workforce::coins(ledger));
                    ledger.at("balance")["n"]=std::to_string(balance+30);
                    run.start(night);
                    const auto dawn=run.send({{"action","advance"},{"seconds",.25}});
                    check(dawn.at("day")==102 && dawn.at("waitingForCenter")==lost &&
                          dawn.at("hiring")==!lost,"wrong dawn state");
                    const Json hire={{"action","hire"},{"crew",{0,0,1,0}}};
                    if (lost) {
                        const auto rejected=run.send(hire);
                        check(rejected.at("money")==balance+30 && rejected.at("note")=="rejected",
                              "payroll charged before rebuilding");
                    } else {
                        check(dawn.at("hiringReserve")==5,"wrong dawn reserve");
                        const auto paid=run.send(hire);
                        check(paid.at("money")==balance && paid.at("hiring")==false,"wage not paid");
                    }
                    const auto prior=run.save();
                    const auto quote=request(false,x,z);
                    const bool allow=balance-50000>=floor;
                    check(quote.at("valid")==true && quote.at("affordable")==allow,"unsafe foundation offer");
                    unchanged(prior,run.save());
                    const auto order=request(true,x,z);
                    const auto after=run.save();
                    check(order.at("valid")==allow && order.at("affordable")==allow &&
                          after.at("villages").size()==(allow?2:1),"unsafe foundation charge");
                    if (!allow) {
                        auto copy=after;
                        for (auto k:{"slotId","savedAt"}) copy.at(k)=prior.at(k);
                        check(copy==prior,"rejected purchase changed the campaign");
                    }
                    const int left=balance+(lost?30:0)-(allow?50000:0);
                    check(run.start(after).at("money")==left,"wrong balance after foundation reload");
                    const auto &center=night.at("structures").front();
                    const double cx=center.at("x"),cz=center.at("z");
                    if (lost) {
                        const auto replacement=run.send({{"action","center"},{"x",cx},{"z",cz}});
                        check(replacement.at("note")=="" && replacement.at("hiring")==true &&
                              replacement.at("hiringReserve")==5,"rebuild blocked");
                        const auto paid=run.send(hire);
                        check(paid.at("money")==left-830 && paid.at("hiring")==false,"deferred wage not paid");
                    }
                    const auto seed=run.send({{"action","plant"},{"crop",0},{"x",cx-6},{"z",cz}});
                    check(seed.at("note")=="" && seed.at("money")==left-(lost?835:5),"seed blocked after expansion");
                }
            }
            std::cout<<"Expansion budget: 8 offers, orders, reloads and sowings\n";
        }
        std::cout<<"Expansion "<<label<<" shift="<<moved<<" purchased and reloaded twice\n";
    }
}
} // namespace wild::campaign::test
