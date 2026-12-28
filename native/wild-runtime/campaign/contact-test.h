#pragma once
#include "worker-contact.h"
#include <iostream>

extern "C" int spatial_body_upsert(double,double,double,double,int,int);
extern "C" int spatial_body_remove(double);

namespace wild::campaign::test {
template<class Replay>
void workerContact(nlohmann::json game,nlohmann::json *out=nullptr) {
    using Json=nlohmann::json;
    Replay run;
    run.start(game);
    if (run.send({{"action","hire"},{"crew",{1,0,0,0}}}).at("note")!="")
        throw std::runtime_error("Contact crew unavailable");
    const auto hired=run.save();
    game["pauses"]=Json::array();
    game["initialPreparation"]=false;
    game["hiringPaidDay"]=game.at("day");
    game["nextId"]=hired.at("nextId");
    game["dayPlan"]={{"at",2.5},{"done",false},{"group",Json::array({"warthog"})},
        {"actors",Json::array({Json{{"species","warthog"},{"hits",1}}})}};
    game["nightPlan"]=nullptr;
    run.start(game);
    auto step=[&](double dt=.25)->Json {
        run.send({{"action","advance"},{"seconds",dt}});
        return run.save();
    };
    Json cut;
    for (int n=0;n<200;++n) {
        const auto frame=step();
        if (workforce::present(frame,"raid") && frame.at("raid").at("animals").front().at("status")=="attacking") {
            cut=frame;
            break;
        }
    }
    if (cut.is_null()) throw std::runtime_error("No committed strike");
    // Contact fixtures use the current wave and a real contract. Only the
    // evacuation position and prior injury are varied, never a path.
    auto setup=[&](double away,int hits=0)->Json {
        auto slot=cut;
        slot["rng"]=1;
        slot["people"]=hired.at("people");
        slot["workers"]=hired.at("workers");
        auto &w=slot.at("workers").front();
        const auto &a=slot.at("raid").at("animals").front();
        const double yaw=a.at("heading");
        w.update(Json{{"x",a.at("x").get<double>()+away*std::sin(yaw)},
            {"z",a.at("z").get<double>()+away*std::cos(yaw)},{"status","returning"},
            {"hits",hits},{"running",true},{"seekingShelter",true}});
        w.erase("nativeRouteAdmission");
        return slot;
    };
    for (int prior:{0,1}) {
        Json original=setup(-1.43,prior);
        if (prior) original["raid"]["animals"][0]["attackRemaining"]=.000001;
        run.start(original);
        Json now=step(.000001);
        const auto &a=now.at("raid").at("animals").front();
        const auto &hit=now.at("workers").front();
        if (hit.at("hits")!=prior+1 || hit.at("incapacitated")!=(prior==1) ||
            !workforce::grounded(hit) || a.at("hitsRemaining")!=0 || a.at("status")!="retreating")
            throw std::runtime_error("Missing or repeated impact");
        const auto &old=original.at("workers").front();
        const double pushed=std::hypot(hit.at("x").get<double>()-old.at("x").get<double>(),
            hit.at("z").get<double>()-old.at("z").get<double>());
        bool confirmed=false;
        for (const Json &e:run.events) if (e.at("type")==(prior?"WorkerIncapacitated":"WorkerHit")) {
            if (confirmed || e.at("collision")!=true || std::abs(e.at("pushed").get<double>()-pushed)>.00001)
                throw std::runtime_error("Contact event mismatch");
            confirmed=true;
        }
        if (!confirmed || !(pushed>.3 && pushed<=2.00001)) throw std::runtime_error("Missing impulse "+std::to_string(pushed));
        if (prior && now.at("people").front().at("recoveryUntil")!=2) throw std::runtime_error("No recovery day");
        if (out) (*out)[prior?"disabled":"fallen"]=now;
        run.start(now);
        bool rising=false,settled=false;
        for (int n=0;n<440;++n) {
            const Json state=step(.125);
            const auto &w=state.at("workers").front();
            if (w.at("hits")!=prior+1) throw std::runtime_error("Repeated contact on restore");
            if (!rising && w.contains("injury") && w.at("injury").at("phase")=="rise") {
                if (out && !prior) (*out)["rising"]=state;
                run.start(state);
                rising=true;
            }
            if (workforce::present(state,"raid")) continue;
            if (state.at("plants").front().at("alive")!=true) throw std::runtime_error("One swing hit two targets");
            if (prior ? w.at("status")=="home" : workforce::present(w,"taskId")) {
                settled=true;
                break;
            }
        }
        if (!rising || !settled) throw std::runtime_error("No work or shelter after recovery");
        std::cout<<"Impact "<<prior+1<<" displaced "<<pushed<<" m, two reloads, correct duty"<<std::endl;
    }
    // Test the same impulse at the same point without the wave's reserved
    // exit corridor, which must stay clear while the boar is present.
    const Json enclosed=setup(-1.43);
    run.start(hired);
    step(.01); // Initialize the walking profile before the alarm.
    const auto &worker=enclosed.at("workers").front();
    const double x=worker.at("x"),z=worker.at("z");
    const double direction=enclosed.at("raid").at("animals").front().at("heading").get<double>()+3.141592653589793;
    const auto radius=workforce::model::workerRadius;
    double px=x,pz=z;
    if (spatial_body_upsert(7998,x,z,radius,0,1)!=1) throw std::runtime_error("Missing impulse body");
    for (int i=0;i<6;++i) {
        const double yaw=direction+i*1.0471975511965976;
        if (spatial_body_upsert(8000+i,x+2.15*radius*std::sin(yaw),z+2.15*radius*std::cos(yaw),radius,0,1)!=1)
            throw std::runtime_error("Missing adjacent body");
    }
    if (spatial::displaceWorker(7998,direction,1.5,px,pz)!=0 || px!=x || pz!=z)
        throw std::runtime_error("Blocked shove displaced the worker");
    for (int i=0;i<6;++i) if (spatial_body_remove(8000+i)!=1) throw std::runtime_error("Lost blocker");
    if (spatial::displaceWorker(7998,direction,1.5,px,pz)!=1.5 ||
        std::abs(std::hypot(px-x,pz-z)-1.5)>1e-8 || spatial_body_remove(7998)!=1)
        throw std::runtime_error("Free shove remained blocked");
    std::cout<<"Impulse: blocked in a ring, 1.5 m after removal"<<std::endl;
    Json frontal=setup(1.9);
    frontal["raid"]["animals"][0]["hitsRemaining"]=2;
    run.start(frontal);
    const Json current=step(.000001);
    if (current.at("workers").front().at("hits")!=1 || current.at("raid").at("encounters").size()!=1 ||
        workforce::grounded(current.at("workers").front())) throw std::runtime_error("Incorrect passing blow");
    for (int error=0;error<4;++error) {
        auto wrong=current;
        if (!error) wrong["raid"]["encounters"].push_back(current.at("raid").at("encounters").front());
        if (error==1) wrong["workers"][0]["hits"]=3;
        if (error==2) wrong["workers"][0]["injury"]={{"phase","fall"},{"remainingMicros",-1}};
        if (error==3) wrong["workers"][0]["hits"]=0;
        bool rejected=false;
        try { run.start(wrong); } catch (const std::invalid_argument &) { rejected=true; }
        if (!rejected) throw std::runtime_error("Invalid worker contact accepted");
    }
    if (out) (*out)["contact"]=current;
    run.start(current);
    const auto resumed=step(.000001);
    if (resumed.at("workers").front().at("hits")!=1 || resumed.at("raid").at("animals").front().at("hitsRemaining")!=1 ||
        resumed.at("rng")!=current.at("rng")) throw std::runtime_error("Reapplied frontal contact");
    frontal["rng"]=12345u;
    run.start(frontal);
    const Json miss=step(.000001);
    if (miss.at("workers").front().at("hits")!=0 || miss.at("raid").at("encounters").size()!=1)
        throw std::runtime_error("Unexpected passing hit");
    run.start(miss);
    if (step(.000001).at("rng")!=miss.at("rng")) throw std::runtime_error("Repeated missed attack");
    for (bool shelter:{false,true}) {
        Json outside=setup(-1.9);
        if (shelter) outside["workers"][0]["status"]="home";
        run.start(outside);
        const auto check=step(.000001);
        if (check.at("workers").front().at("hits")!=0 || check.at("rng")!=outside.at("rng"))
            throw std::runtime_error("Hit a sheltered or rear worker");
    }
    std::cout<<"Frontal contact remembered, no back or shelter damage"<<std::endl;
    // A worker between two attackers can receive two independent hits.
    Json pair=setup(1.9);
    auto &cohort=pair["raid"]["animals"];
    const auto &first=cohort.front();
    const double heading=first.at("heading");
    auto next=pair.at("nextId").get<int>();
    const auto second="animal-"+std::to_string(next++), crop="plant-"+std::to_string(next++);
    const auto sequence=pair.at("sequence").get<int>();
    pair["nextId"]=next;
    pair["sequence"]=sequence+1;
    auto place=[&](Json &row,double distance,double side) {
        row["x"]=float(first.at("x").get<double>()+distance*std::sin(heading)+side*std::cos(heading));
        row["z"]=float(first.at("z").get<double>()+distance*std::cos(heading)-side*std::sin(heading));
    };
    Json peer=first;
    peer["id"]=second;
    peer["attackId"]="attack-"+std::to_string(sequence);
    peer["heading"]=heading-1.5707963267948966;
    peer["targetId"]=crop;
    place(peer,1.9,1.9);
    place(peer["exit"],1.9,8.);
    place(peer["spawn"],1.9,7.);
    Json adjacent=pair.at("plants").front();
    adjacent["id"]=crop;
    place(adjacent,1.9,1.);
    pair["plants"].push_back(adjacent);
    cohort.push_back(peer);
    auto &orders=pair.at("wildEncounter").at("orders");
    Json lease=orders.front();
    lease["actor"]=second;
    lease["crop"]=crop;
    lease["contact"]={{"x",peer.at("x")},{"z",peer.at("z")}};
    orders.push_back(lease);
    run.start(pair);
    const Json two=step(.000001);
    const auto &victim=two.at("workers").front();
    if (victim.at("hits")!=2 || !workforce::grounded(victim) || !victim.at("incapacitated") ||
        !std::all_of(two.at("raid").at("animals").begin(),two.at("raid").at("animals").end(),
            [](const Json &a){return a.at("hitsRemaining")==0 && a.at("status")=="retreating";}))
        throw std::runtime_error("Competing attacks");
    run.start(two);
    if (step(.01).at("workers").front().at("hits")!=2) throw std::runtime_error("Lost two-body result");
    std::cout<<"Two animals, one hit each, retained injury"<<std::endl;
    // The day boundary must not remove a body or hire its owner twice.
    Json late=two;
    late["raid"]=nullptr;
    late["nightPlan"]={{"at",420.},{"done",true},{"group",Json::array({"warthog"})}};
    late.erase("wildEncounter");
    late["time"]=late["elapsed"]=599.999999;
    run.start(late);
    const Json today=step(.000001);
    if (today.at("day")!=2 || today.at("workers").size()!=1 || !workforce::grounded(today.at("workers").front()))
        throw std::runtime_error("Evacuation lost at dawn");
    run.start(today);
    if (run.send({{"action","hire"},{"crew",{1,0,0,0}}}).at("note")!="")
        throw std::runtime_error("Next shift rejected");
    const Json hires=run.save();
    const auto &workers=hires.at("workers");
    if (workers.size()!=2 || workers[0].at("personId")==workers[1].at("personId") ||
        workers[0].at("personId")!=victim.at("personId"))
        throw std::runtime_error("Overlapping contracts");
    run.start(hires);
    bool returned=false;
    for (int i=0;i<240;++i) {
        const Json frame=step();
        const auto &w=frame.at("workers").front();
        if (workforce::present(w,"taskId")) throw std::runtime_error("Working while injured");
        if (w.at("status")=="home") { returned=true; break; }
    }
    if (!returned) throw std::runtime_error("Lost injured worker on next day");
    std::cout<<"Next shift started during recovery, two people, confirmed return"<<std::endl;
    Json door=setup(1.9,1);
    auto &down=door["workers"][0];
    const auto &v=door.at("villages").front();
    const auto &entry=workforce::present(v,"entry")?v.at("entry"):v;
    down["x"]=entry.at("x");
    down["z"]=entry.at("z");
    down["running"]=false;
    down["injury"]={{"phase","fall"},{"remainingMicros",1}};
    run.start(door);
    const Json standing=step(.000001);
    if (standing.at("workers").front().at("injury").at("phase")!="rise")
        throw std::runtime_error("Premature entrance");
    run.start(standing);
    bool sheltered=false;
    for (int n=0;n<40;++n) {
        const Json frame=step(.1);
        if (frame.at("workers").front().at("status")=="home") {
            sheltered=true;
            break;
        }
    }
    if (!sheltered) throw std::runtime_error("Not sheltered at entrance");
    std::cout<<"Entered village after getting up"<<std::endl;
}
} // namespace wild::campaign::test
