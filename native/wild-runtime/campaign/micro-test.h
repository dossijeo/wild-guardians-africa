#pragma once
#include "microevents.h"
#include "harvest.h"
#include <iostream>

namespace wild::campaign::test {
template<class Replay>
void microControl(nlohmann::json game,nlohmann::json *out=nullptr) {
    using Json=nlohmann::json;
    using namespace workforce;
    auto require=[](bool pass,const char *reason) {
        if (!pass) throw std::runtime_error(reason);
    };
    Replay run;
    auto hiring=game;
    game["pauses"]=Json::array();
    game["initialPreparation"]=false;
    game["hiringPaidDay"]=game.at("day");
    game["dayPlan"]=nullptr;
    game["nightPlan"]=nullptr;
    game.erase("wildMicro");
    const auto target=game.at("plants").front().at("id");
    const auto balance=coins(game.at("ledger"));
    Json view={{"action","microSchedule"},{"speed",1},{"frequency","adaptive"},{"economy",true},
               {"moving",false},{"losses",true},{"blocked",false},{"visible",Json::array({target})}};
    auto advance=[&](double dt){return run.send({{"action","advance"},{"seconds",dt}});};
    auto soundCount=[](const Json &reply,const char *id) {
        const auto &cues=reply.at("cues");
        return std::count(cues.begin(),cues.end(),id);
    };
    if (out) {
        auto scene=game;
        micro::state(scene)["idle"]=18*micro::second;
        run.start(scene);
        (*out)["field"]=run.save();
    }
    run.start(game);
    require(run.send(view).at("note")=="","Schedule rejected");
    require(!advance(8.99).contains("microevent"),"Retroactive opportunity");
    const auto first=advance(.01);
    const auto &t=first.at("microevent");
    require(t.at("type")=="seeds" && t.at("targetId")==target && t.at("intro")==true &&
            t.at("effect")=="M" && t.at("amount")==1 && t.at("remainingMicros")==13000000,"First offer");
    const auto id=t.at("id");
    const Json hit={{"action","microSettle"},{"ticket",id},{"outcome","completed"}};
    const auto active=run.save();
    if (out) (*out)["ticket"]=active;
    require(!run.start(active).contains("microevent"),"Ticket exposed before visibility");
    require(run.send(hit).at("note")=="rejected","Unknown visibility on restore");
    const Json observation={{"speed",1},{"visible",Json::array({target})},{"moving",false},{"blocked",false}};
    auto observed=run.send({{"action","advance"},{"seconds",.25},{"microView",observation}});
    require(observed.at("defense").at("microevent")==observed.at("microevent") &&
        observed.at("microevent").at("remainingMicros")==12750000,"First visible frame lost its ticket");
    require(!soundCount(observed,"farm_seeds_drop") && !observed.contains("microReceipt"),"Load replayed contact");
    auto touch=observation;
    touch["contact"]=id;
    const auto press=run.send({{"action","advance"},{"seconds",.05},{"microView",touch}});
    const auto hold=run.send({{"action","advance"},{"seconds",.05},{"microView",touch}});
    require(soundCount(press,"farm_seeds_drop")==1 && !soundCount(hold,"farm_seeds_drop") &&
            !soundCount(press,"eco_gain") && !press.contains("microReceipt"),"Repeated or unearned sound");
    auto hidden=observation;
    hidden["visible"]=Json::array();
    auto unseen=run.send({{"action","advance"},{"seconds",.25},{"microView",hidden}});
    require(!unseen.contains("microevent") && !unseen.at("defense").contains("microevent") &&
            !unseen.contains("microReceipt") && run.save().at("wildMicro").at("ticket").at("id")==id &&
            coins(run.save().at("ledger"))==balance,"Hidden ticket was displayed or cancelled");
    hidden["moving"]=true;
    hidden["completed"]=id;
    const auto pan=run.send({{"action","advance"},{"seconds",.25},{"microView",hidden}});
    require(!pan.contains("microReceipt") && pan.at("money")==balance,"Offscreen claim accepted");
    const auto back=run.send({{"action","advance"},{"seconds",.25},{"microView",observation}});
    require(back.at("microevent").at("id")==id && back.at("microevent").at("remainingMicros")==11900000,
            "Pan restarted the offer or changed its natural deadline");
    run.start(active);
    auto gesture=touch;
    gesture["completed"]=id;
    auto collect=run.send({{"action","advance"},{"seconds",.25},{"microView",gesture}});
    const auto &receipt=collect.at("microReceipt");
    require(soundCount(collect,"farm_seeds_drop")==1 && soundCount(collect,"eco_gain")==1 &&
            receipt.at("ticket")==id && receipt.at("delta")==1 && receipt.at("result")=="success",
            "Missing receipt or confirmed sounds");
    require(!collect.contains("microevent") && collect.at("money")==balance+1,"Gesture not settled");
    auto repeat=run.send({{"action","advance"},{"seconds",.25},{"microView",gesture}});
    require(!soundCount(repeat,"eco_gain") && !soundCount(repeat,"farm_seeds_drop") &&
            !repeat.contains("microReceipt"),"Replayed receipt or sound");
    require(repeat.at("money")==balance+1 && repeat.at("elapsed")>collect.at("elapsed"),
        "Late gesture charged again or stalled the clock");
    run.start(active);
    run.send(view);
    Json forged=hit;
    forged["amount"]=5;
    require(!micro::validInput(forged) && run.send(forged).at("note")=="rejected","Client set award");
    auto saved=run.save();
    const auto quote=run.send({{"action","previewVillage"},{"culture",game.at("culture")},{"x",108},{"z",24}});
    require(quote.at("note")=="rejected" && quote.at("microevent")==saved.at("wildMicro").at("ticket") &&
            run.save().at("wildMicro")==saved.at("wildMicro"),"Preview altered pending microevent");
    run.start(saved);
    run.send(view);
    require(run.send(hit).at("note")=="" && run.send(hit).at("note")=="rejected","Duplicate claim");
    auto paid=run.save();
    require(coins(paid.at("ledger"))==balance+1 && paid.at("wildMicro").at("rewards")==1 &&
            paid.at("wildMicro").at("income")==0 && paid.at("awakenings").at("current").at("eventsCompleted")==1,
            "Award or awakening wrong");
    run.start(paid);
    run.send(view);
    require(run.send(hit).at("note")=="rejected" && !advance(1).contains("microevent"),"Replayed payment");
    run.start(saved);
    view["speed"]=5;
    run.send(view);
    require(advance(64.999995).at("microevent").at("remainingMicros")==1,"Speed or lifetime drift");
    auto last=run.save();
    run.start(last);run.send(view);
    auto timeout=advance(.000005);
    require(timeout.at("microReceipt").at("result")=="expired" &&
        !timeout.contains("microevent") && run.send(hit).at("note")=="rejected","Late completion");
    run.start(last);
    require(!advance(1).contains("microevent") && run.save().at("wildMicro").at("ticket").at("remainingMicros")==1,
            "An absent first view consumed the offer");
    run.start(last);view["blocked"]=true;
    require(!run.send(view).contains("microevent") && !run.save().at("plants").front().contains("microLoss"),
            "Blocked display penalized");
    view["blocked"]=false;view["speed"]=1;
    auto invalid=last;
    invalid["wildMicro"]["ticket"]["remainingMicros"]=13000001;
    bool rejected=false;
    try { run.start(invalid); } catch (const std::exception &) { rejected=true; }
    require(rejected,"Forged deadline accepted");

    // A prior release could have already reserved a loss. Switching the
    // feature off does not annul it or create a second charge.
    auto loss=game;
    auto &old=micro::state(loss);
    old["version"]=1;old["previousIncome"]=800;old["reserved"]=1;old["losses"]=true;
    auto &legacyPlant=loss["plants"].front();
    legacyPlant["species"]="platano";legacyPlant["microLoss"]=1;
    run.start(loss);run.send({{"action","microDisable"}});loss=run.save();
    require(loss.at("plants").front().at("microLoss")==1,"Dropped committed loss");
    auto tomorrow=loss;
    tomorrow["day"]=2;
    micro::dawn(tomorrow);
    require(micro::picked(tomorrow,tomorrow.at("plants").front(),267*500)==267*500,"New day cap bypassed");
    auto &crop=loss.at("plants").front();
    crop["growth"]=duration("platano");
    crop["harvestRequested"]=true;
    const auto &profile=model::workers[0];
    Json worker={{"id","worker-1"},{"profile",profile.profile},{"x",crop.at("x")},{"z",crop.at("z")},
                 {"centerId",crop.at("centerId")}};
    reap(loss,worker,crop);
    auto &crate=loss.at("crates").back();
    deliver(loss,worker,crate);
    const int net=(267*(profile.bonus?6:5)+4)/5-1;
    require(coins(loss.at("ledger"))==balance+net && loss.at("wildMicro").at("income")==net &&
            !crop.contains("microLoss") && loss.at("wildMicro").at("settled")==1,"Pickup loss not settled once");
    bool repeated=false;
    try { deliver(loss,worker,crate); } catch (const std::logic_error &) { repeated=true; }
    require(repeated && loss.at("wildMicro").at("income")==net,"Repeated income");

    // Real approach, not a simulated callback. Force the second watering
    // boundary on this plot and leave assignment and movement to the planner.
    hiring["dayPlan"]=nullptr;
    run.start(hiring);
    require(run.send({{"action","hire"},{"crew",{0,0,1,0}}}).at("note")=="","Watering hire");
    auto field=run.save();
    auto &p=field.at("plants").front();
    auto &water=p.at("water");
    water.front()["status"]="manual";
    water.at(1)["status"]="due";
    p["growth"]=water.at(1).at("at");
    bool changed=false;
    for (auto &job:field.at("tasks")) if (job.at("targetId")==target && job.at("kind")=="initial") {
        job["kind"]="water";changed=true;
    }
    require(changed,"Missing initial job");
    auto &m=micro::state(field);m["seen"]=true;
    micro::issue(field,m,*micro::find("raincloud"),p);
    run.start(field);run.send(view);advance(.5);
    const auto moving=run.save().at("workers").front();
    require(moving.at("status")=="walking" && present(moving,"taskId"),"No irrigation route");
    const auto rain=run.send({{"action","microSettle"},{"ticket",m.at("ticket").at("id")},{"outcome","completed"}});
    require(rain.at("microReceipt").at("effect")=="W" && rain.at("microReceipt").at("amount")==1,
            "Irrigation while approaching");
    auto watered=run.save();
    require(watered.at("plants").front().at("water").at(1).at("status")=="manual" &&
        !present(watered.at("workers").front(),"taskId"),"Lost irrigation cancellation");
    advance(32.);
    require(std::count_if(run.events.begin(),run.events.end(),[](const Json &e) {
        return e.at("type")=="WaterSatisfied";
    })==1,"Duplicate irrigation");
    std::cout<<"Microevents: isolated credit, active restore, 5x, legacy pickup, live watering\n";
}
} // namespace wild::campaign::test
