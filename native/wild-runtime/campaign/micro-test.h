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
    game["pauses"]=Json::array();
    game["initialPreparation"]=false;
    game["hiringPaidDay"]=game.at("day");
    game["dayPlan"]=nullptr;
    game["nightPlan"]=nullptr;
    auto &plant=game.at("plants").front();
    const auto target=plant.at("id");
    const auto balance=coins(game.at("ledger"));
    Json view={{"action","microSchedule"},{"speed",1},{"frequency","adaptive"},{"economy",true},
               {"moving",false},{"losses",true},{"blocked",false},{"visible",Json::array({target})}};
    const Json hit={{"action","microSettle"},{"ticket","micro:1"},{"outcome","completed"}};
    Replay run;
    auto advance=[&](double dt){return run.send({{"action","advance"},{"seconds",dt}});};
    auto issue=[&](int rng,int income,const char *expected) {
        Json snapshot=game;
        auto &m=micro::state(snapshot);
        m["previousIncome"]=income;
        m["rng"]=rng;
        run.start(snapshot);
        require(run.send(view).at("note")=="","Schedule rejected");
        require(!advance(14).contains("microevent"),"Retroactive opportunity");
        auto reply=advance(1);
        require(reply.at("microevent").at("type")==expected && reply.at("microevent").at("targetId")==target,
                "Invalid opportunity");
    };
    if (out) {
        // Start just before the opportunity. The normal camera and timer
        // must trigger it on both clients. The first xorshift32 draw is 1.
        auto scene=game;
        auto &m=micro::state(scene);
        m["previousIncome"]=100;
        m["rng"]=4071982377u;
        m["idle"]=18*micro::second;
        m["remaining"]=0;
        m["economy"]=true;
        run.start(scene);
        (*out)["field"]=run.save();
    }
    issue(1,100,"seeds");
    const auto active=run.save();
    run.start(active);
    const Json observation={{"speed",1},{"visible",Json::array({target})},{"moving",false},{"blocked",false}};
    auto observed=run.send({{"action","advance"},{"seconds",.25},{"microView",observation}});
    require(observed.at("defense").at("microevent")==observed.at("microevent") &&
        observed.at("microevent").at("remainingMicros")==5750000,"First visible frame lost its ticket");
    auto soundCount=[](const Json &reply,const char *id) {
        const auto &cues=reply.at("cues");
        return std::count(cues.begin(),cues.end(),id);
    };
    require(!soundCount(observed,"farm_seeds_drop") && !observed.contains("microReceipt"),"Load replayed contact");
    auto touch=observation;
    touch["contact"]="micro:1";
    const auto press=run.send({{"action","advance"},{"seconds",.05},{"microView",touch}});
    const auto hold=run.send({{"action","advance"},{"seconds",.05},{"microView",touch}});
    require(soundCount(press,"farm_seeds_drop")==1 && !soundCount(hold,"farm_seeds_drop") &&
            !soundCount(press,"eco_gain") && !press.contains("microReceipt"),"Repeated or unearned sound");
    auto hidden=observation;
    hidden["visible"]=Json::array();
    auto unseen=run.send({{"action","advance"},{"seconds",.25},{"microView",hidden}});
    require(!unseen.contains("microevent") && !unseen.at("defense").contains("microevent") &&
        coins(run.save().at("ledger"))==balance,"Hidden ticket still displayed");
    run.start(active);
    auto gesture=touch;
    gesture["completed"]="micro:1";
    auto collect=run.send({{"action","advance"},{"seconds",.25},{"microView",gesture}});
    require(soundCount(collect,"farm_seeds_drop")==1 && soundCount(collect,"eco_gain")==1 &&
            collect.at("microReceipt")==Json{{"ticket","micro:1"},{"delta",1}},"Missing receipt or confirmed sounds");
    require(!collect.contains("microevent") && collect.at("money")==balance+1,"Gesture not settled");
    auto repeat=run.send({{"action","advance"},{"seconds",.25},{"microView",gesture}});
    require(!soundCount(repeat,"eco_gain") && !soundCount(repeat,"farm_seeds_drop") &&
            !repeat.contains("microReceipt"),"Replayed receipt or sound");
    require(repeat.at("money")==balance+1 && repeat.at("elapsed")>collect.at("elapsed"),
        "Late gesture charged again or stalled the clock");
    issue(1,100,"seeds");
    Json forged=hit;
    forged["amount"]=5;
    require(!micro::validInput(forged) && run.send(forged).at("note")=="rejected","Client set award");
    auto saved=run.save();
    const auto quote=run.send({{"action","previewVillage"},{"culture",game.at("culture")},{"x",108},{"z",24}});
    require(quote.at("note")=="rejected" && quote.at("microevent")==saved.at("wildMicro").at("ticket") &&
            run.save().at("wildMicro")==saved.at("wildMicro"),"Preview altered pending microevent");
    if (out) (*out)["ticket"]=saved;
    require(run.start(saved).at("microevent").at("remainingMicros")==6000000,"Lost ticket on restore");
    require(run.send(hit).at("note")=="rejected","Unknown visibility on restore");
    run.send(view);
    require(run.send(hit).at("note")=="" && run.send(hit).at("note")=="rejected","Duplicate claim");
    auto paid=run.save();
    require(coins(paid.at("ledger"))==balance+1 && paid.at("wildMicro").at("rewards")==1 &&
            paid.at("awakenings").at("current").at("eventsCompleted")==1,"Award or awakening wrong");
    run.start(paid);
    run.send(view);
    require(run.send(hit).at("note")=="rejected" && !advance(1).contains("microevent"),"Replayed payment");
    issue(1,99,"seeds");
    const auto capped=run.send(hit);
    require(!soundCount(capped,"eco_gain") && capped.at("microReceipt").at("delta")==0,
            "Budget exhaustion sounded like a payment");
    require(coins(run.save().at("ledger"))==balance,"Budget exceeded");
    issue(8,800,"butterflies");
    run.send(hit);
    require(coins(run.save().at("ledger"))==balance,"Cosmetic paid");
    plant["species"]="platano";
    issue(5,800,"birds");
    view["speed"]=5;
    run.send(view);
    require(advance(29.999995).at("microevent").at("remainingMicros")==1,"Speed or lifetime drift");
    auto last=run.save();
    run.start(last);
    run.send(view);
    require(!advance(.000005).contains("microevent") && run.send(hit).at("note")=="rejected","Late completion");
    auto loss=run.save();
    require(loss.at("plants").front().at("microLoss")==1 && loss.at("wildMicro").at("reserved")==1 &&
            coins(loss.at("ledger"))==balance,"Reservation incorrectly applied");
    run.start(loss);
    run.send({{"action","advance"},{"seconds",.1},{"microView",observation}});
    require(run.save().at("plants").front().at("microLoss")==1,"Camera cleared committed loss");
    run.send({{"action","microDisable"}});
    require(!run.save().at("plants").front().contains("microLoss"),"Disabled loss persisted");
    run.start(last);
    view["visible"]=Json::array();
    run.send(view);
    require(!advance(1).contains("microevent") && !run.save().at("plants").front().contains("microLoss"),
            "Hidden target penalized");
    run.start(last);
    require(!advance(1).contains("microevent") && !run.save().at("plants").front().contains("microLoss"),
            "Unsupported display retained a stale ticket");
    view["visible"]=Json::array({target});
    run.start(last);
    view["blocked"]=true;
    require(!run.send(view).contains("microevent") && !run.save().at("plants").front().contains("microLoss"),
            "Blocked display penalized");
    view["blocked"]=false;
    auto invalid=last;
    invalid["wildMicro"]["ticket"]["remainingMicros"]=6000001;
    bool rejected=false;
    try { run.start(invalid); } catch (const std::exception &) { rejected=true; }
    require(rejected,"Forged deadline accepted");
    auto removed=last;
    removed.at("plants").clear();
    micro::Director director;
    view["visible"]=Json::array({target});
    director.command(removed,view);
    require(!removed.at("wildMicro").contains("ticket"),"Lost target stayed active");
    auto paused=last;
    paused.at("pauses").push_back("hiring");
    director.command(paused,view);
    require(!paused.at("wildMicro").contains("ticket") && !paused.at("plants").front().contains("microLoss"),
            "Paused settlement");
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
    std::cout<<"Microevents: single credit, cosmetic, budget, 5x expiry, hidden, pickup and delivery "<<net<<"\n";
}
} // namespace wild::campaign::test
