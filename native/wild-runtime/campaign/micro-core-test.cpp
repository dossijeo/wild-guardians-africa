#include "micro-fixture.h"
#include "dawn.h"
#include <iostream>

namespace {
using namespace wild::campaign::micro;
namespace farm=wild::campaign::workforce;
using fixture::response;
using fixture::scenario;
using fixture::view;
void check(bool pass,const char *label) { if (!pass) throw std::runtime_error(label); }
Json saveRead(Json game) {
    auto snapshot=Json::parse(game.dump());
    checkCheckpoint(snapshot);
    return snapshot;
}
Json finish(Json &game) {
    Director owner;
    owner.observe(game,view(game,true,true));
    owner.advance(game,0);
    return response(owner).at("microReceipt");
}
// Exercise actual selection independently of the direct settlement fixtures.
// Isolate each type via its peers' ordinary cooldowns, never by injecting a ticket.
void schedulerTest() {
    for (const auto &def:catalogue) {
        auto slot=scenario(def,0);
        const auto input=view(slot);
        auto &m=state(slot);
        m.erase("ticket");m.erase("waterIndex");
        m["seen"]=true;m["shown"]=0;m["rng"]=1;
        m["emergencyGap"]=0;m["recent"]=Json::array();m["wait"]=Json::object();
        for (const auto &other:catalogue)
            if (other.id!=def.id) m["wait"][std::string(other.id)]=2*second;
        auto offer=[&](Json game,Json observation) {
            Director owner;
            owner.observe(game,observation);
            owner.advance(game,second);
            auto &stateNow=state(game);
            if (!stateNow.contains("ticket")) return false;
            const auto &ticket=stateNow.at("ticket");
            check(ticket.at("type")==def.id && ticket.at("targetId")==input.at("visible").front() &&
                  ticket.at("durationMicros")==second*(def.duration+3),"scheduler target");
            return true;
        };
        check(offer(slot,input),"unreachable event");
        auto hidden=input;hidden["visible"]=Json::array();
        check(!offer(slot,hidden),"invisible offer");
        auto spent=slot;
        state(spent)[counter(def.effect)]=def.effect==Effect::water || def.effect==Effect::coin?1:2;
        check(!offer(spent,input),"quota ignored");
        if (def.category==Category::emergency) {
            auto early=slot;state(early)["emergencyGap"]=1;
            check(!offer(early,input),"emergency burst");
        }
        if (def.habitat!=Habitat::all) {
            auto elsewhere=slot;elsewhere["biome"]=def.habitat==Habitat::wet?"sabana":"manglares";
            check(!offer(elsewhere,input),"wrong biome");
        }
        if (def.period!=Period::any) {
            auto offTime=slot;offTime["time"]=def.period==Period::night?1:farm::model::calendar::daySeconds+1;
            check(!offer(offTime,input),"wrong period");
        }
    }
    std::cout<<"Selection: 40 reachable, blocked by visibility, caps, habitat, period and emergency gap\n";
}
void catalogueTest() {
    int m=0,d=0,g=0,w=0;
    for (const auto &def:catalogue) {
        auto slot=scenario(def,0);
        const auto rng=slot.at("rng"),elapsed=slot.at("elapsed");
        const auto &ticket=slot.at("wildMicro").at("ticket");
        check(ticket.at("durationMicros")==second*(def.duration+3),"first family duration");
        check(ticket.at("id").get<std::string>().size()<=31,"ticket capacity");
        auto input=view(slot,true,true);
        auto game=saveRead(saveRead(slot));
        Director owner;
        check(!owner.visibleTicket(game),"invisible upon restore");
        owner.observe(game,input);
        check(owner.visibleTicket(game),"eligible anchor hidden");
        owner.advance(game,0);
        const auto reply=response(owner);
        const auto &receipt=reply.at("microReceipt");
        check(receipt.at("result")=="success" && receipt.at("reason")=="ok" &&
              receipt.at("ticket")==ticket.at("id") && receipt.at("effect")==code(def.effect) &&
              receipt.at("targetId")==ticket.at("targetId") && receipt.at("amount")==amount(def.effect),
              "receipt mismatch");
        check(receipt.at("delta")==int(def.effect==Effect::coin),"balance delta");
        check(response(owner).size()==1,"receipt replay");
        const auto &p=game.at("plants").front();
        const auto &meter=game.at("awakenings");
        switch(def.effect) {
        case Effect::coin:++m;
            check(farm::coins(game.at("ledger"))==6 && game.at("wildMicro").at("income")==0,"coin sale");break;
        case Effect::awakening:++d;
            check(meter.at("progress")==100 && receipt.at("value")==100 && meter.at("total")==0,"charge");break;
        case Effect::growth:++g;check(p.at("growth")==15,"growth");break;
        case Effect::water:++w;
            check(p.at("water").at(1).at("status")=="manual" && game.at("tasks").empty(),"water");break;
        }
        check(farm::coins(game.at("ledger"))==5+int(def.effect==Effect::coin),"foreign coin");
        check(meter.at("current").at("eventsCompleted")==1 && used(state(game))==1 &&
              game.at("rng")==rng && game.at("elapsed")==elapsed,"shared clock or count");
        auto restored=saveRead(saveRead(game));
        auto facts=restored.at("awakenings").at("current");
        auto eventScore=[&](){return wild::campaign::dawn::scores(facts,1,0,true,500.).at("events").get<double>();};
        check(facts.at("microBenefitsPaid")==1 && eventScore()==0,"double reward at dawn");
        facts["eventsCompleted"]=2;
        check(eventScore()==2,"unrelated event lost credit");
        facts.erase("microBenefitsPaid");
        check(eventScore()==4,"historical credit changed");
        Director other;
        other.observe(restored,input);other.advance(restored,0);
        check(restored==game && response(other).size()==1,"late or duplicate gesture");
        auto ignored=slot;
        Director quiet;
        quiet.observe(ignored,view(ignored));
        quiet.advance(ignored,ticket.at("remainingMicros").get<Tick>());
        const auto expired=response(quiet).at("microReceipt");
        check(expired.at("result")=="expired" && expired.at("attempted")==false && expired.at("amount")==0 &&
              ignored.at("plants")==slot.at("plants") && ignored.at("ledger")==slot.at("ledger") &&
              ignored.at("awakenings")==slot.at("awakenings") && used(state(ignored))==0,"ignored event cost");
        std::cout<<def.id<<" "<<code(def.effect)<<" "<<amount(def.effect)<<" success + expiry + replay\n";
    }
    check(m+d+g+w==40 && m && d && g && w,"missing benefit");
    std::cout<<"M="<<m<<" D="<<d<<" G="<<g<<" W="<<w<<"\n";
}
void boundaries() {
    auto g=scenario(*find("weeds"));
    auto &p=g.at("plants").front();
    p["growth"]=65;
    p["nextTolerancePenalty"]=.5;
    check(finish(g).at("result")=="success" && p.at("growth")==70 &&
        p.at("water")[1].at("status")=="due" && p.at("water")[1].at("wait")==35 &&
        g.at("tasks").size()==1 && g.at("tasks")[0].at("kind")=="water","water boundary");
    g=scenario(*find("weeds"));
    g["plants"][0]["growth"]=135;
    g["plants"][0]["water"][1]["status"]="manual";
    check(finish(g).at("result")=="success" && g["plants"][0]["growth"]==140 &&
          g["plants"][0]["harvestRequested"]==true && g.at("tasks").size()==1 &&
          g.at("tasks")[0].at("kind")=="harvest","harvest boundary");
    auto deny=[](Json game,const char *reason) {
        const auto before=game;
        const auto r=finish(game);
        check(r.at("reason")==reason && r.at("result")=="cancelled" && r.at("amount")==0 &&
              used(state(game))==used(before.at("wildMicro")) && game.at("plants")==before.at("plants") &&
              before.at("ledger")==game.at("ledger"),"wrong cancellation");
    };
    g=scenario(*find("weeds"));g["plants"][0]["growth"]=65.0001;deny(g,"short");
    g["plants"][0]["growth"]=140;deny(g,"mature");
    g["plants"][0]["growth"]=70;g["plants"][0]["water"][1]["status"]="due";deny(g,"water");
    g["plants"][0]["alive"]=false;deny(g,"target");
    g=scenario(*find("fireflies"));g["awakenings"]["progress"]=99.25;deny(g,"full");
    g["awakenings"]["progress"]=100;deny(g,"full");
    g["awakenings"]["enabled"]=false;deny(g,"target");
    g=scenario(*find("seeds"));state(g)["rewards"]=1;deny(g,"limit");
    g=scenario(*find("raincloud"));g["plants"][0]["water"][1]["status"]="manual";deny(g,"served");
    auto stale=scenario(*find("raincloud"));Director sameTick;
    sameTick.observe(stale,view(stale,true));
    auto &crop=stale["plants"][0];
    farm::satisfyWater(stale,crop,crop["water"][1],nullptr);
    crop["water"].push_back({{"at",120},{"status","due"},{"wait",0}});
    sameTick.advance(stale,100000);
    check(response(sameTick).at("microReceipt").at("reason")=="served" && used(state(stale))==0 &&
        crop["water"][2]["status"]=="due","same tick second irrigation");
}
struct Reservations {
    int removed=0,dirty=0;
    void releaseJobs(Json &game,const std::string &crop,bool remove,const std::string *task) {
        check(!remove && crop=="plant-2" && task && *task=="task-90","wrong lease");
        auto &tasks=game.at("tasks");tasks.erase(tasks.begin());++removed;
    }
    void changed(){++dirty;}
};
void irrigation() {
    for(const auto &profile:farm::model::workers) for (int step=0;step<4;++step) {
        auto game=scenario(*find("raincloud"));
        const double left=(1.-profile.markers.pour+(step==1?.001:-.001))*farm::model::workTimes.water;
        game["workers"].push_back({{"id","worker-1"},{"profile",profile.profile},
            {"status",step==0?"walking":"acting"},{"taskId","task-90"},{"actionRemaining",left/profile.speed}});
        game["tasks"][0]["workerId"]="worker-1";
        if (step==3) {
            game["tasks"][0]["kind"]="initial";
            game["workers"][0]["actionRemaining"]=farm::model::workTimes.initial/profile.speed;
        }
        farm::enqueueTask(game,"structure-1","harvest","plant-2");
        Reservations reservations;
        Director d(reservations);
        d.observe(game,view(game,true));d.advance(game,0);
        const auto receipt=response(d).at("microReceipt");
        if (step<=1) check(receipt.at("result")=="success" && reservations.removed==1 &&
            game["tasks"].size()==1 && game["tasks"][0]["kind"]=="harvest","approach or before pour");
        else check(receipt.at("reason")=="served" && !reservations.removed &&
            game["tasks"].size()==2,"committed pour or sowing");
    }
}
void claimDeadline() {
    for (int speed:{1,2,5}) for (bool late:{false,true}) {
        auto slot=scenario(catalogue[0]);
        auto observe=view(slot);
        auto claim=view(slot,true);
        observe["speed"]=speed;claim["speed"]=speed;
        Director owner;
        owner.observe(slot,observe);
        owner.advance(slot,speed*(13*second-(late?0:1)));
        auto prior=response(owner);
        if (late) check(prior.at("microReceipt").at("result")=="expired","deadline not closed");
        else check(state(slot).at("ticket").at("remainingMicros")==1,"last instant missing");
        owner.observe(slot,claim);
        owner.advance(slot,100000*speed);
        const auto result=response(owner);
        if (late) check(!result.contains("microReceipt") && used(state(slot))==0,"late claim paid");
        else check(result.at("microReceipt").at("result")=="success" &&
                   used(state(slot))==1,"valid claim lost to step time");
    }
}
void countersAndClock() {
    auto g=scenario(*find("seeds"));
    auto &m=state(g);
    for(int sales:{0,99,100,199,200,499,500,800}) {
        m["previousIncome"]=sales;
        check(cap(m,true)==std::clamp(sales/100,1,5),"sales cap");
    }
    m["rewards"]=3;m["growth"]=2;m["watering"]=1;
    check(!available(m,Effect::coin) && !available(m,Effect::awakening),"six total");
    income(g,250);g["day"]=2;dawn(g);
    check(used(m)==0 && cap(m,true)==2 && m.contains("ticket"),"dawn quota and unfinished offer");
    auto nextDay=saveRead(g);
    check(finish(nextDay).at("result")=="success","offer lost at dawn");
    for (const auto &def:catalogue) {
        auto slot=scenario(def);
        Director owner;
        const auto key=state(slot).at("ticket").at("id");
        auto camera=view(slot);
        camera["visible"]=Json::array();
        camera["moving"]=true;
        owner.observe(slot,camera);
        owner.advance(slot,100000);
        owner.reconcile(slot,true);
        const auto ticket=state(slot).at("ticket");
        camera["blocked"]=true;
        owner.observe(slot,camera);
        owner.advance(slot,second);
        check(!owner.visibleTicket(slot) && ticket==state(slot).at("ticket"),"modal dropped offer");
        owner.observe(slot,view(slot,true));
        owner.advance(slot,100000);
        const auto receipt=response(owner).at("microReceipt");
        check(receipt.at("ticket")==key && receipt.at("result")=="success","pan interrupted gesture");
    }
    auto original=scenario(*find("seeds"),0);
    auto pausedGame=original;
    Director d;
    auto input=view(original);
    input["speed"]=5;
    d.observe(pausedGame,input);d.advance(pausedGame,5000001);
    check(state(pausedGame)["ticket"]["remainingMicros"]==12*second,"5x");
    input["paused"]=true;input["visible"]=Json::array();
    d.observe(pausedGame,input);
    const auto frozen=pausedGame;d.advance(pausedGame,7*second);
    check(pausedGame==frozen,"paused");
    input=view(original);input["speed"]=5;
    d.observe(pausedGame,input);d.advance(pausedGame,59999998);
    check(state(pausedGame)["ticket"]["remainingMicros"]==1,"subtick");
    d.advance(pausedGame,1);
    check(!state(pausedGame).contains("ticket") && state(pausedGame).at("ignored")==1,"expiry");
    auto failed=scenario(*find("seeds"));
    for(int i=1;i<=2;++i) {
        if(i==2) issue(failed,state(failed),catalogue[0],failed["plants"][0]);
        d.observe(failed,view(failed,false,true));
        d.advance(failed,state(failed)["ticket"]["remainingMicros"].get<Tick>());
        auto r=response(d).at("microReceipt");
        check(r.at("suggestHold")==bool(i==2),"hold suggestion");
    }
    auto first=scenario(*find("seeds"));
    first.erase("wildMicro");
    auto o=view(original);o["frequency"]="high";
    Director live;live.observe(first,o);live.advance(first,9*second-1);
    check(!state(first).contains("ticket"),"early");
    live.advance(first,1);
    check(state(first)["ticket"]["intro"]==true && state(first)["ticket"]["type"]=="seeds","first seeds");
    live.advance(first,13*second);response(live);
    check(state(first)["remaining"]==15*second,"high spacing");
    issue(first,state(first),catalogue[0],first["plants"][0]);
    live.advance(first,10*second);response(live);
    check(state(first)["remaining"]==30*second,"twice ignored");
    auto quiet=scenario(catalogue[0]);o["frequency"]="off";
    live.observe(quiet,o);live.advance(quiet,60*second);
    check(!state(quiet).contains("ticket") && used(state(quiet))==0,"off");
}
} // namespace
int main() try {
    schedulerTest();catalogueTest();boundaries();irrigation();claimDeadline();countersAndClock();
    std::cout<<"PASS 40 microevents\n";
    return 0;
} catch(const std::exception &e) {
    std::cerr<<e.what()<<"\n";return 1;
}
