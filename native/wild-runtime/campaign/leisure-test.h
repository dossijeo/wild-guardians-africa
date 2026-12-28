#pragma once
#include "leisure.h"

namespace wild::campaign::test {
template<class Replay> void leisureControl(const nlohmann::json &scene,nlohmann::json *out=nullptr) {
    using Json=nlohmann::json;
    using namespace workforce;
    Replay run;
    run.start(scene);
    run.send({{"action","hire"},{"crew",{1,0,0,0}}});
    Json shift=run.save();
    shift["dayPlan"]=nullptr;
    shift["structures"].front()["hp"]=590;
    run.start(shift);
    auto step=[&](double dt=.25)->Json {
        run.send({{"action","advance"},{"seconds",dt}});
        return run.save();
    };
    auto worker=[](const Json &g)->const Json & {return g.at("workers").front();};
    Json rest,watch,walk;
    for (int n=0;n<600 && walk.is_null();++n) {
        const auto now=step();
        const auto &w=worker(now);
        if (!present(w,"idleState")) continue;
        const auto &s=w.at("idleState");
        if (s.at("mode")=="rest" && rest.is_null()) rest=now;
        if (s.at("mode")=="watch" && watch.is_null()) watch=now;
        if (s.at("mode")=="walk" && s.at("x")!=w.at("x")) walk=now;
    }
    for (const auto *slot:{&rest,&watch,&walk}) {
        if (slot->is_null()) throw std::runtime_error(std::string("Missing leisure phase ")+
            (slot==&rest?"rest":slot==&watch?"watch":"walk"));
        if (worker(*slot).contains("path")) throw std::runtime_error("Saved derived path");
        for (int i=0;i<2;++i) {
            run.start(*slot);
            const auto back=run.save();
            if (worker(back).at("idleState")!=worker(*slot).at("idleState") ||
                back.at("elapsed")!=slot->at("elapsed") || back.at("ledger")!=slot->at("ledger"))
                throw std::runtime_error("Leisure replayed on restore");
        }
    }
    if (out) {
        (*out)["rest"]=rest;
        (*out)["watch"]=watch;
        (*out)["stroll"]=walk;
    }
    run.start(watch);
    const simtime::Tick left=worker(watch).at("idleState").at("remainingMicros");
    auto nearly=step(simtime::seconds(left-1));
    if (worker(nearly).at("idleState").at("remainingMicros")!=1) throw std::runtime_error("Leisure clock drift");
    run.start(nearly);
    if (!leisure::strolling(worker(step(.000001)))) {
        // A watch can end without a stroll. It cannot extend itself.
        if (worker(run.save()).at("idleState").at("mode")!="rest") throw std::runtime_error("Watch extended");
    }
    run.start(walk);
    bool moved=false,finished=false;
    for (int n=0;n<48;++n) {
        const auto now=step(.1);
        const auto &w=worker(now);
        if (w.at("running")==true || w.at("runRemaining")!=worker(walk).at("runRemaining"))
            throw std::runtime_error("Ambient running");
        moved|=w.at("x")!=worker(walk).at("x") || w.at("z")!=worker(walk).at("z");
        if (!leisure::strolling(w)) {finished=true; break;}
    }
    if (!moved || !finished) throw std::runtime_error("Stroll not resumed");
    auto blocked=walk;
    blocked["workers"].front()["idleState"]["x"]=blocked.at("structures").front().at("x");
    blocked["workers"].front()["idleState"]["z"]=blocked.at("structures").front().at("z");
    run.start(blocked);
    const auto atRest=step(.05);
    if (leisure::strolling(worker(atRest)) || worker(atRest).at("x")!=worker(walk).at("x") ||
        worker(atRest).at("z")!=worker(walk).at("z")) throw std::runtime_error("Blocked walk retained");
    run.start(walk);
    if (!leisure::strolling(worker(step(.05)))) throw std::runtime_error("No active stroll");
    run.send({{"action","repair"},{"targetId",walk.at("structures").front().at("id")}});
    const auto paid=step(.05);
    if (!present(worker(paid),"taskId") || present(worker(paid),"idleState"))
        throw std::runtime_error("Stroll blocked paid work");
    bool fixed=false;
    for (int i=0;i<200 && !fixed;++i) fixed=step().at("structures").front().at("hp")==600;
    if (!fixed) throw std::runtime_error("Unfinished service after stroll");
    auto emergency=walk;
    const auto alarm=simtime::after(walk.at("time"),.05);
    emergency["dayPlan"]={{"at",alarm},{"done",false},{"group",Json::array({"warthog"})}};
    if (out) (*out)["stroll-alarm"]=emergency;
    run.start(emergency);
    const auto cut=step();
    if (!present(cut,"raid") || cut.at("time")!=alarm || present(worker(cut),"idleState") ||
        worker(cut).at("status")!="returning") throw std::runtime_error("Stroll delayed alarm");
    auto bad=watch;
    bad["workers"].front()["idleState"]["remainingMicros"]=-1;
    bool refused=false;
    try { run.start(bad); } catch (const std::invalid_argument &) { refused=true; }
    if (!refused) throw std::runtime_error("Accepted invalid watch clock");
    std::cout<<"Leisure: rest "<<rest.at("time")<<" watch "<<watch.at("time")<<" stroll "<<walk.at("time")
             <<" alarm "<<cut.at("time")<<" six reloads and service passed"<<std::endl;
}
} // namespace wild::campaign::test
