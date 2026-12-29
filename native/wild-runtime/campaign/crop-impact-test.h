#pragma once
#include "crop-impact.h"
#include "../world-terrain-state.h"
#include <iostream>

namespace wild::campaign::test {
template<class Replay>
void cropAttack(nlohmann::json game,nlohmann::json *out=nullptr) {
    using Json=nlohmann::json;
    game["pauses"]=Json::array();
    game["initialPreparation"]=false;
    game["hiringPaidDay"]=game.at("day");
    game["dayPlan"]={{"at",2.5},{"done",false},{"group",Json::array({"warthog"})},
        {"actors",Json::array({Json{{"species","warthog"},{"hits",1}}})}};
    game["nightPlan"]=nullptr;
    const auto id=game.at("plants").front().at("id");
    Replay run;
    run.start(game);
    Json before;
    auto next=[&](){run.send({{"action","advance"},{"seconds",.25}}); return run.save();};
    for (int i=0;i<200;++i) {
        const Json current=next();
        if (!workforce::present(current,"raid")) continue;
        const auto &a=current.at("raid").at("animals").front();
        if (a.at("targetId")!=nullptr && a.at("targetId")!=id)
            throw std::runtime_error("Missed exposed crop: "+a.dump());
        if (a.at("status")=="attacking") {
            before=current;
            break;
        }
    }
    if (before.is_null()) throw std::runtime_error("Crop strike not committed");
    if (out) (*out)["crop"]=before;
    for (bool restore:{false,true}) {
        if (restore) run.start(before);
        bool finished=false;
        for (int i=0;i<160;++i) {
            const Json state=next();
            if (workforce::present(state,"raid")) continue;
            if (state.at("plants").front().at("alive")!=false || state.at("awakenings").at("current").at("losses")!=1 ||
                !state.at("crates").empty() || state.at("ledger")!=before.at("ledger") ||
                state.at("structures").front().at("hp")!=before.at("structures").front().at("hp"))
                throw std::runtime_error("Incorrect crop settlement");
            const auto destroyed=std::count_if(run.events.begin(),run.events.end(),[](auto &e){return e.at("type")=="CropDestroyed";});
            if (destroyed!=1) throw std::runtime_error("Repeated crop destruction");
            std::cout<<"Crop attack restored="<<restore<<" at "<<state.at("elapsed")<<" one loss"<<std::endl;
            finished=true;
            break;
        }
        if (!finished) throw std::runtime_error("Stalled crop raid");
    }
    // The farm is between the incoming boar and the field. A shield on
    // the farm misses the detour. A shield on the field intercepts it.
    for (int placement=0;placement<3;++placement) for (bool reopen:{false,true}) {
        const bool onField=placement!=0, delayed=placement==2;
        auto detour=game;
        detour["time"]=detour["elapsed"]=322.875;
        detour["nightPlan"]=detour["dayPlan"];
        detour["nightPlan"]["at"]=323.;
        detour["dayPlan"]=nullptr;
        detour["rng"]=10000; // Enter from negative Z.
        const auto &where=onField?detour.at("plants").front():detour.at("structures").front();
        const double x=where.at("x"),z=where.at("z");
        run.start(detour);
        Json state;
        for (int i=0;i<16 && !workforce::present(state,"raid");++i) state=next();
        // The detour itself can outlast the spell. Protect the field
        // once the animal is already moving along the side of the farm.
        if (delayed) for (int i=0;i<32;++i) state=next();
        if (state.at("raid").at("animals").front().at("z")>=0 ||
            run.send({{"action","shield"},{"x",x},{"z",z}}).at("note")!="")
            throw std::runtime_error("Missing shield detour setup");
        if (reopen) run.start(run.save());
        state=next();
        if (state.at("raid").at("animals").front().at("targetId")!=id)
            throw std::runtime_error("Shield changed crop ownership");
        if (reopen) run.start(state);
        for (int i=0;i<320 && workforce::present(state,"raid");++i) {
            const auto &a=state.at("raid").at("animals").front();
            if (a.at("status")!="retreating" && !state.at("spells").empty() &&
                std::hypot(a.at("x").get<double>()-x,a.at("z").get<double>()-z)<1.95+a.at("radius").get<double>()-1e-5)
                throw std::runtime_error("Crop approach crossed shield");
            state=next();
        }
        if (workforce::present(state,"raid") || state.at("plants").front().at("alive")!=delayed ||
            state.at("structures").front().at("hp")!=game.at("structures").front().at("hp"))
            throw std::runtime_error("Wrong shield interception on crop detour");
        std::cout<<"Crop detour on field="<<onField<<" delayed="<<delayed<<" reopened="<<reopen<<std::endl;
    }

    for (int bad=0;bad<4;++bad) {
        auto changed=before;
        if (bad==0) changed["plants"][0]["alive"]=false;
        if (bad==1) changed["wildEncounter"]["orders"][0]["contact"]["x"]=0;
        if (bad==2) changed["raid"]["animals"][0]["damageProfile"]={
            {"cropDamage",1},{"structureDamage",20},{"areaCap",8},{"attackRadius",2.5}};
        if (bad==3) changed["raid"]["animals"][0]["targetId"]=game.at("structures").front().at("id");
        bool rejected=false;
        try { run.start(changed); } catch (const std::invalid_argument &) { rejected=true; }
        if (!rejected) throw std::runtime_error("Accepted invalid crop checkpoint");
    }
    run.start(game);
    if (run.send({{"action","multiply"},{"targetId",id}}).at("note")!="")
        throw std::runtime_error("Cannot activate crop bonus");
    const auto activated=run.save();
    if (!workforce::present(activated.at("plants").front(),"multiplyPower"))
        throw std::runtime_error("No crop bonus to release");
    bool released=false;
    for (int i=0;i<240;++i) {
        const Json current=next();
        if (current.at("plants").front().at("alive")==true) continue;
        run.start(current);
        const Json saved=run.save();
        const auto &lost=saved.at("plants").front();
        if (workforce::present(lost,"multiplyPower") || workforce::present(lost,"multiplyHarvest") ||
            saved.at("ledger")!=activated.at("ledger") || !saved.at("crates").empty())
            throw std::runtime_error("Lost crop retained a bonus or paid out");
        for (const auto &t:saved.at("tasks")) if (t.at("targetId")==id)
            throw std::runtime_error("Lost crop still has a worker task");
        released=true;
        break;
    }
    if (!released) throw std::runtime_error("No settlement of boosted crop");
    std::cout<<"Crop attack: four rejected checkpoints and one forfeited bonus"<<std::endl;
    // With our last standing plant protected by the introductory cap a
    // selected approach must fall back without consuming a crop lease.
    auto protectedFarm=game;
    protectedFarm["dayPlan"]=nullptr;
    protectedFarm["time"]=301.;
    protectedFarm["elapsed"]=301.;
    protectedFarm["nightPlan"]=game.at("dayPlan");
    protectedFarm["nightPlan"]["at"]=302.;
    protectedFarm["nightPlan"]["introductory"]=true;
    run.start(protectedFarm);
    bool began=false,ended=false;
    for (int i=0;i<240;++i) {
        const Json current=next();
        if (workforce::present(current,"raid")) {
            began=true;
            if (current.at("raid").at("animals").front().at("targetId")==id)
                throw std::runtime_error("Reserved last introductory crop");
        } else if (began) {
            if (current.at("plants").front().at("alive")!=true ||
                current.at("structures").front().at("hp")>=game.at("structures").front().at("hp"))
                throw std::runtime_error("Introductory crop quota or fallback failed");
            ended=true;
            break;
        }
    }
    if (!began || !ended) throw std::runtime_error("No introductory alarm");
    std::cout<<"Crop attack: introductory cap passed"<<std::endl;
    // A second blow must be replanned from the body at the old crop. It
    // cannot be spent on a dead plant, including after a saved flight.
    auto repeat=game;
    repeat["dayPlan"]["actors"][0]["hits"]=2;
    run.start(repeat);
    bool paid=false,done=false;
    for (int i=0;i<320;++i) {
        const Json current=next();
        if (!paid && current.at("plants").front().at("alive")==false) {
            paid=true;
            run.start(current);
        }
        if (!paid || workforce::present(current,"raid")) continue;
        if (current.at("structures").front().at("hp")!=game.at("structures").front().at("hp").template get<int>()-20 ||
            current.at("awakenings").at("current").at("losses")!=1)
            throw std::runtime_error("Missed center after crop or crop paid twice: "+current.at("structures").front().at("hp").dump()+" losses="+current.at("awakenings").at("current").at("losses").dump());
        done=true;
        break;
    }
    if (!done) throw std::runtime_error("Stalled repeat attack");
    std::cout<<"Crop attack: second swing on center after restore"<<std::endl;
    auto group=game;
    group["dayPlan"]["group"].push_back("hyena");
    group["dayPlan"]["actors"].push_back(Json{{"species","hyena"},{"hits",1}});
    run.start(group);
    bool shared=false;
    done=false;
    for (int i=0;i<320;++i) {
        const Json current=next();
        if (!workforce::present(current,"raid")) {
            if (!shared) continue;
            if (current.at("awakenings").at("current").at("losses")!=1 ||
                current.at("structures").front().at("hp")>=game.at("structures").front().at("hp"))
                throw std::runtime_error("Shared target blocked center or duplicated loss");
            done=true;
            break;
        }
        int cropOwners=0,centerOwners=0;
        for (auto &a:current.at("raid").at("animals")) {
            if (a.at("targetId")==id) ++cropOwners;
            if (a.at("targetId")==game.at("structures").front().at("id")) ++centerOwners;
        }
        if (cropOwners>1) throw std::runtime_error("Two attackers claimed one crop");
        if (!shared && cropOwners && centerOwners) {
            shared=true;
            run.start(current);
        }
    }
    if (!done) throw std::runtime_error("Competing attacks stalled");
    std::cout<<"Crop attack: two attackers, one crop owner and one center"<<std::endl;
    // The pair of crossing routes enters immediately before dawn. An
    // ungranted request must release its claim, a granted one can finish.
    auto late=group;
    late["time"]=late["elapsed"]=599.875;
    late["nightPlan"]=group.at("dayPlan");
    late["nightPlan"]["at"]=599.9375;
    late["dayPlan"]=nullptr;
    run.start(late);
    bool sunrise=false,withdrew=false;
    for (int tick=0;tick<280;++tick) {
        const Json current=next();
        for (const auto &event:run.events) if (event.at("type")=="AnimalRetreating" &&
            event.at("reason")=="unclaimed-at-dawn" && event.at("hitsRemaining")==1) withdrew=true;
        if (current.at("day")!=2) continue;
        if (!withdrew || workforce::present(current,"raid") || current.at("structures").front().at("hp")!=600)
            throw std::runtime_error("Blocked approach consumed a hit at dawn");
        sunrise=true;
        break;
    }
    if (!sunrise) throw std::runtime_error("Unclaimed approach stalled calendar");
    std::cout<<"Crop attack: dawn closed pending route, no double spending"<<std::endl;
    // Persisted target, one impact, bounded splash at half strength.
    auto field=before;
    auto &animal=field["raid"]["animals"][0];
    animal["damageProfile"]={{"cropDamage",1},{"structureDamage",20},{"areaCap",2},
                             {"attackRadius",2.5},{"peripheralWeight",.5}};
    const double heading=animal.at("heading");
    auto &plants=field.at("plants");
    for (double offset:{1.25,2.4,-1.25}) {
        Json p=plants.front();
        auto nextId=field.at("nextId").get<int>();
        p["id"]="plant-"+std::to_string(nextId);
        field["nextId"]=nextId+1;
        p["x"]=p.at("x").get<double>()+offset*std::sin(heading);
        p["z"]=p.at("z").get<double>()+offset*std::cos(heading);
        plants.push_back(std::move(p));
    }
    run.start(field);
    Json wounded;
    for (int i=0;i<30;++i) {
        const Json current=next();
        if (current.at("plants").front().at("alive")==true) continue;
        wounded=current;
        break;
    }
    if (wounded.is_null()) throw std::runtime_error("Missed area strike");
    run.start(wounded);
    const Json settled=next();
    const auto &survivors=settled.at("plants");
    if (survivors.at(1).value("attackHits",0.)!=.5 || survivors.at(1).at("alive")!=true ||
        survivors.at(2).value("attackHits",0.)!=0 || survivors.at(3).value("attackHits",0.)!=0 ||
        settled.at("awakenings").at("current").at("losses")!=1)
        throw std::runtime_error("Wrong area selection or repeated damage");
    std::cout<<"Crop attack: nearest peripheral half hit, cap and reloaded wound passed"<<std::endl;
    // Two animals facing each other across adjacent crops. The first
    // strike also destroys the second target exactly at its own deadline.
    auto pair=before;
    auto &targets=pair.at("plants");
    auto neighbor=targets.front();
    const double bearing=pair.at("raid").at("animals").front().at("heading");
    auto shift=[&](Json &row,double d) {
        row["x"]=targets.front().at("x").get<double>()+d*std::sin(bearing);
        row["z"]=targets.front().at("z").get<double>()+d*std::cos(bearing);
    };
    shift(neighbor,2.);
    auto fresh=pair.at("nextId").get<int>();
    const auto crop="plant-"+std::to_string(fresh++);
    const auto rival="animal-"+std::to_string(fresh++);
    neighbor["id"]=crop;
    targets.push_back(neighbor);
    pair["nextId"]=fresh;
    auto &cohort=pair["raid"]["animals"];
    cohort.front()["damageProfile"]={{"cropDamage",2},{"structureDamage",20},{"areaCap",2},{"attackRadius",2.5}};
    auto peer=cohort.front();
    const auto seq=pair.at("sequence").get<int>();
    peer["attackId"]="attack-"+std::to_string(seq);
    pair["sequence"]=seq+1;
    peer["id"]=rival;
    peer["targetId"]=crop;
    peer["heading"]=bearing-3.141592653589793;
    shift(peer,3.7);
    // Spatial approach endpoints use the navigation grid's float coordinates.
    for (auto k:{"x","z"}) peer[k]=peer.at(k).get<float>();
    shift(peer["exit"],7.);
    shift(peer["spawn"],6.);
    cohort.push_back(peer);
    auto &orders=pair.at("wildEncounter").at("orders");
    auto lease=orders.front();
    lease["actor"]=rival;
    lease["crop"]=crop;
    lease["contact"]={{"x",peer.at("x")},{"z",peer.at("z")}};
    orders.push_back(lease);
    run.start(pair);
    bool interrupted=false;
    for (int tick=0;tick<32;++tick) {
        const Json current=next();
        if (current.at("plants").front().at("alive")==true) continue;
        const auto &actors=current.at("raid").at("animals");
        if (current.at("plants").back().at("alive")!=false ||
            current.at("awakenings").at("current").at("losses")!=2 ||
            actors.at(0).at("hitsRemaining")!=0 || actors.at(1).at("hitsRemaining")!=1 ||
            actors.at(1).at("targetId")==crop)
            throw std::runtime_error("Charged a strike after losing its target");
        run.start(current);
        interrupted=true;
        break;
    }
    if (!interrupted) throw std::runtime_error("Simultaneous target loss unresolved");
    bool exited=false;
    for (int i=0;i<320;++i) {
        const Json current=next();
        if (workforce::present(current,"raid")) continue;
        if (current.at("awakenings").at("current").at("losses")!=2 || !current.at("crates").empty())
            throw std::runtime_error("Simultaneous target settled twice");
        exited=true;
        break;
    }
    if (!exited) throw std::runtime_error("Stalled after losing crop target");
    std::cout<<"Crop attack: peer lost target at impact, kept its credit and retired"<<std::endl;
    auto shielded=game;
    shielded.update(Json{{"day",2},{"hiringPaidDay",2},{"completedNights",1},{"elapsed",600.}});
    run.start(shielded);
    bool cast=false,safe=false;
    const auto &plot=game.at("plants").front();
    for (int i=0;i<280;++i) {
        const Json current=next();
        if (!workforce::present(current,"raid")) {
            if (!cast) continue;
            if (current.at("plants").front().at("alive")!=true) throw std::runtime_error("Shield leaked crop hit");
            safe=true;
            break;
        }
        const auto &a=current.at("raid").at("animals").front();
        if (!cast && a.at("targetId")==id && shield::distance(a,plot.at("x"),plot.at("z"))<5.) {
            const Json reply=run.send({{"action","shield"},{"x",plot.at("x")},{"z",plot.at("z")}});
            if (reply.at("note")!="") throw std::runtime_error("Shield placement denied");
            cast=true;
        }
    }
    if (!safe) throw std::runtime_error("Protected approach did not retire");
    std::cout<<"Crop attack: field shield passed"<<std::endl;
    // A hit interrupted by the guardian is not a debit. Restore a stunned
    // body without replaying the interruption or losing its current target.
    run.start(shielded);
    bool stunned=false,settledAfterStun=false;
    for (int i=0;i<320;++i) {
        const Json current=next();
        if (!workforce::present(current,"raid")) {
            if (!stunned) continue;
            if (current.at("plants").front().at("alive")!=false ||
                current.at("awakenings").at("current").at("losses")!=1)
                throw std::runtime_error("Lost strike after stun");
            settledAfterStun=true;
            break;
        }
        const auto &a=current.at("raid").at("animals").front();
        if (stunned || a.at("status")!="attacking") continue;
        if (a.at("targetId")!=id || run.send({{"action","attack"},{"targetId",a.at("id")}}).at("note")!="")
            throw std::runtime_error("Cannot interrupt a crop strike");
        const auto save=run.save();
        const auto &paused=save.at("raid").at("animals").front();
        if (paused.at("hitsRemaining")!=1 || !paused.contains("magicStunUntil") ||
            save.at("wildEncounter").at("orders").front().at("crop")!=id)
            throw std::runtime_error("Incorrect interruption settlement");
        run.start(save);
        stunned=true;
    }
    if (!settledAfterStun) throw std::runtime_error("Stalled crop after stun");
    std::cout<<"Crop attack: guardian stopped a pending swing, reloaded and paid once"<<std::endl;
}
// Build the second center by a normal command. The first formation ruins
// the original one, the second wave must find and damage its successor.
template<class Replay>
void alternateCenter(nlohmann::json game,nlohmann::json *out=nullptr) {
    using Json=nlohmann::json;
    game["pauses"]=Json::array();
    game["initialPreparation"]=false;
    game["hiringPaidDay"]=game.at("day");
    game["dayPlan"]=nullptr;
    game["nightPlan"]=nullptr;
    workforce::post(game.at("ledger"),"test-profit",2000);
    Replay run;
    run.start(game);
    if (run.send({{"action","center"},{"x",83.},{"z",12.}}).at("note")!="")
        throw std::runtime_error("No second farm site");
    auto farm=run.save();
    // Limit only the available bearings, not the clock or the health of
    // either goal. The same alarm must use the unobstructed center.
    if (run.send({{"action","extra"},{"crew",{6,6,6,6}}}).at("note")!="")
        throw std::runtime_error("Cannot hire perimeter crew");
    auto blocked=run.save();
    const auto &original=blocked.at("structures").front();
    const auto hull=terrain::centerFootprint(original,blocked.at("villages").front(),blocked);
    double x0=original.at("x"),x1=x0,z0=original.at("z"),z1=z0;
    for (const auto &p:hull) {
        x0=std::min(x0,double(p[0])); x1=std::max(x1,double(p[0]));
        z0=std::min(z0,double(p[1])); z1=std::max(z1,double(p[1]));
    }
    x0-=1; x1+=1; z0-=1; z1+=1;
    size_t index=0;
    auto place=[&](double x,double z) {
        auto &w=blocked.at("workers").at(index++);
        w.erase("nativeRouteAdmission");
        w.update(Json{{"status","idle"},{"x",x},{"z",z}});
    };
    for (int i=0;i<8;++i) {
        const double x=x0+(x1-x0)*i/7;
        place(x,z0); place(x,z1);
    }
    for (int i=1;i<=4;++i) {
        const double z=z0+(z1-z0)*i/5;
        place(x0,z); place(x1,z);
    }
    const auto alternate=blocked.at("structures").back().at("id");
    blocked["time"]=blocked["elapsed"]=47.25;
    blocked["dayPlan"]={{"at",47.25},{"done",false},{"group",Json::array({"warthog"})},
        {"actors",Json::array({Json{{"species","warthog"},{"hits",1}}})}};
    run.start(blocked);
    run.send({{"action","advance"},{"seconds",.1},{"requestId",1}});
    const Json entry=run.save();
    if (entry.at("time")!=47.25 || !workforce::present(entry,"raid") ||
        entry.at("wildEncounter").at("focus")!=alternate || entry.at("ledger")!=blocked.at("ledger") ||
        entry.at("structures").front().at("hp")!=600)
        throw std::runtime_error("Blocked primary did not release the raid");
    run.start(entry);
    run.send({{"action","advance"},{"seconds",.1},{"requestId",2}});
    const Json resumed=run.save();
    if (resumed.at("time")!=47.35 || resumed.at("wildEncounter").at("focus")!=alternate ||
        resumed.at("raid").at("id")!=entry.at("raid").at("id"))
        throw std::runtime_error("Lost alternate center on load");
    if (out) (*out)["crowd"]=blocked;
    std::cout<<"Retarget: 24 occupied approaches, intact first center, second selected at alarm tick"<<std::endl;
    farm.at("structures").front()["hp"]=127;
    const auto second=farm.at("structures").back().at("id");
    const auto roster=Json::array({Json{{"species","warthog"},{"hits",1}}});
    farm["time"]=farm["elapsed"]=322.875;
    farm["nightPlan"]={{"at",323.},{"group",Json::array({"warthog"})},{"introductory",true},{"done",false},
        {"pressureVersion",1},{"pressureFacts",Json::object()},{"actors",roster},{"waves",Json::array({roster,roster})}};
    run.start(farm);
    bool restored=false;
    for (int tick=0;tick<320;++tick) {
        run.send({{"action","advance"},{"seconds",.25}});
        const Json current=run.save();
        if (workforce::present(current,"raid")) {
            if (current.at("raid").at("waveIndex")==1 && !restored) {
                if (current.at("wildEncounter").at("focus")!=second ||
                    current.at("plants").front().at("centerId")!=second)
                    throw std::runtime_error("Stale center between formations");
                if (out) (*out)["centers"]=current;
                run.start(current);
                restored=true;
            }
            continue;
        }
        if (!restored) continue;
        if (current.at("structures").front().at("status")!="ruined" ||
            current.at("structures").back().at("hp")!=580 ||
            current.at("plants").front().at("centerId")!=second || current.at("ledger")!=farm.at("ledger"))
            throw std::runtime_error("Incorrect multi-center settlement");
        std::cout<<"Retarget: first center ruined, second reopened at 600 and hit once"<<std::endl;
        return;
    }
    throw std::runtime_error("Lost second formation");
}
} // namespace wild::campaign::test
