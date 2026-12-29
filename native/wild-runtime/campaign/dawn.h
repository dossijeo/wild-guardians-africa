#pragma once
#include "shift.h"
#include "micro-economy.h"
#include "view.h"
#include "wall-defense.h"
#include <cmath>
#include <limits>

namespace wild::campaign::dawn {
namespace model=workforce::model;

inline double unit(double value) { return std::clamp(value,0.,1.); }
inline double rounded(double value) { return std::floor(value*1e6+.5)/1e6; }

// Each physical admission contributes once, including later groups of a raid.
inline void exposure(Json &game,const Json &facts) {
    auto *record=workforce::dailyRecord(game);
    if (!record) return;
    auto &r=*record;
    const auto key=facts.at("id").get<std::string>()+":"+std::to_string(facts.at("waveIndex").get<int>());
    if (workforce::contains(r.at("raidIds"),key)) return;
    r.at("raidIds").push_back(key);
    r.at("exposed")=std::max(r.at("exposed").get<int>(),facts.at("exposedLiving").get<int>());
    int hits=0;
    for (const auto &actor:facts.at("actors")) hits+=std::max(0,actor.at("hitsRemaining").get<int>());
    r.at("threat")=r.at("threat").get<double>()+unit(hits/4.);
}

inline Json scores(const Json &facts,int day,int active,bool center,double balance) {
    auto value=[&](const char *name){return facts.at(name).get<double>();};
    const double reserve=std::max(30.,value("wages"));
    const double care=value("opportunity")>0?unit(value("productive")/value("opportunity")):0;
    const double activity=unit(value("productive"));
    const double agriculture=8*care*activity;
    const double wages=value("wages")+value("repairs");
    const double margin=wages+value("seedBasis")>0?unit((value("delivered")-value("seedBasis"))/std::max(1.,wages)):0;
    const double sustainable=center?unit(balance/reserve):0;
    const double economy=8*std::max(margin,care*activity*.75)*sustainable;
    const double survival=value("exposed")>0?unit(1-value("losses")/value("exposed")):0;
    const double defense=center?12*survival*(.5+unit((day-1)/30.)*.5)*unit(value("threat")):0;
    const double events=std::min(4.,value("eventsCompleted")*2);
    const double penalty=!center?3:balance<reserve?2:0;
    const double positive=agriculture+economy+defense+events;
    const double earned=positive/(1.+model::diminishing*active);
    return {{"agriculture",rounded(agriculture)},{"economy",rounded(economy)},{"defense",rounded(defense)},
            {"events",events},{"penalty",penalty},{"positive",rounded(positive)},{"earned",rounded(earned)},
            {"care",rounded(care)},{"activity",rounded(activity)},{"sustainable",rounded(sustainable)},
            {"survival",rounded(survival)},{"active",active}};
}

inline void evaluate(Json &game) {
    auto *record=workforce::dailyRecord(game);
    if (!record) return;
    const int day=game.at("day");
    auto &a=game.at("awakenings");
    if (a.at("lastEvaluatedDay")>=day) return;
    int count=0;
    for (const auto &p:game.at("plants")) if (p.at("alive")==true && workforce::present(p,"blessing")) ++count;
    for (const auto &s:game.at("structures"))
        if (s.at("kind")=="wall" && s.at("status")=="intact" && s.at("hp")>0 && workforce::present(s,"blessing")) ++count;
    Json summary=scores(*record,day,count,activeCenter(game)!=nullptr,double(workforce::coins(game.at("ledger"))));
    const double before=a.at("progress");
    const double after=before>=100?100:rounded(std::clamp(before+summary.at("earned").get<double>()-
                                                         summary.at("penalty").get<double>(),0.,100.));
    summary.update(Json{{"day",day},{"before",before},{"after",after},{"delta",rounded(after-before)},{"facts",*record}});
    a["progress"]=after;
    a["history"].push_back(summary);
    a["lastEvaluatedDay"]=day;
    a["streak"]=summary.at("positive")>=18?a.at("streak").get<int>()+1:0;
    workforce::publishEvent(game,{{"type","AwakeningDayEvaluated"},{"summary",std::move(summary)}});
    if (before<100 && after==100) workforce::publishEvent(game,{{"type","AwakeningReady"}});
}

inline void retire(Json &game) {
    std::unordered_set<std::string> keep;
    auto &crates=game.at("crates");
    crates.erase(std::remove_if(crates.begin(),crates.end(),[](const auto &c){return c.at("delivered")==true;}),crates.end());
    for (const auto &c:crates) if (workforce::present(c,"sourcePlantId")) keep.insert(c.at("sourcePlantId").get<std::string>());
    for (const auto &s:game.at("spells"))
        if (s.at("remaining")>0 && workforce::present(s,"targetPlantId")) keep.insert(s.at("targetPlantId").get<std::string>());
    auto &plants=game.at("plants");
    plants.erase(std::remove_if(plants.begin(),plants.end(),[&](const Json &p) {
        return p.at("alive")!=true && !keep.count(p.at("id").get_ref<const std::string &>());
    }),plants.end());
}

inline int cheapestSeed() {
    int seed=model::crops[0].cost;
    for (const auto &crop:model::crops) seed=std::min(seed,crop.cost);
    return seed;
}

// Once service has been resolved, a null center is a stranded asset, not
// a day's work. If the last center fell, rebuilding can restore service.
template<class Usable> inline bool anyProduce(const Json &game,Usable usable) {
    for (const auto &crate:game.at("crates"))
        if (!workforce::present(crate,"delivered") && usable(crate)) return true;
    for (const auto &p:game.at("plants"))
        if (p.at("alive")==true && !workforce::present(p,"blessing") && usable(p)) return true;
    return false;
}

inline bool hasProduce(const Json &game,bool center) {
    return anyProduce(game,[&](const Json &row) {
        return !center || workforce::present(row,"centerId");
    });
}

// Keep enough cash for the first productive order after paying the crew.
// Only a standing center makes a wall refund available before sowing.
inline int startupCost(const Json &game) {
    const bool center=activeCenter(game)!=nullptr;
    int seed=hasProduce(game,center)?0:cheapestSeed();
    if (center && seed) {
        for (const auto &s:game.at("structures")) {
            if (s.at("kind")!="wall") continue;
            seed=std::max(0,seed-walls::refund(s));
            if (!seed) break;
        }
    }
    return (center?0:model::centerPrice)+seed;
}

inline constexpr int wageFloor=std::min(model::terms.young,model::terms.older);

inline int minimum(const Json &game) {
    return startupCost(game)+wageFloor;
}

// Discretionary spending must leave a route back to production. Before
// payroll the crew still needs paying. Afterwards, do not charge it twice.
inline int spendingReserve(const Json &game) {
    if (game.at("hiringPaidDay")!=game.at("day")) return minimum(game);
    return std::max(wageFloor,startupCost(game));
}

// The normal reserve remains in force for discretionary purchases. Never
// demand a second wage for restoring basic production in a paid shift.
inline bool canPlace(const Json &game,bool plant,int price) {
    const auto balance=workforce::coins(game.at("ledger"));
    if (balance<price) return false;
    if (balance-price>=wageFloor) return true;
    if (game.at("hiringPaidDay")!=game.at("day")) return false;
    if (plant) return price==cheapestSeed() && !hasProduce(game,true);
    return !activeCenter(game) && balance>=startupCost(game);
}

// Apply only to surviving crops. Sampling order and the persisted draw
// state are observable on a subsequent day, even for a positive event.
inline void applyWeather(Json &game) {
    auto &event=game.at("eventPlan");
    if (event.is_null() || event.at("applied")==true) return;
    std::vector<Json *> candidates;
    for (auto &p:game.at("plants")) {
        if (p.at("alive")!=true || workforce::present(p,"blessing")) continue;
        if (!event.at("species").is_null() && event.at("species")!=p.at("species")) continue;
        candidates.push_back(&p);
    }
    Draws random{game.at("rng").get<std::uint32_t>()};
    for (size_t n=candidates.size();n>1;--n) std::swap(candidates[n-1],candidates[random.index(int(n))]);
    game["rng"]=random.state;
    const auto &kind=event.at("kind");
    const double magnitude=event.at("magnitude");
    if (event.at("negative")==true) {
        const double fraction=event.at("affectedFraction");
        if (!(fraction>=0 && fraction<=1)) throw std::invalid_argument("Invalid event coverage");
        candidates.resize(size_t(candidates.size()*fraction));
    }
    Json affected=Json::array();
    for (auto *plant:candidates) {
        auto &p=*plant;
        auto &water=p.at("water");
        const double total=workforce::duration(p.at("species")),growth=p.at("growth");
        if (kind=="frost") {
            if (growth>=total) continue;
            p["growth"]=std::max(0.,growth-total*.1);
        } else if (kind=="plague") {
            if (growth>=total) continue;
            auto due=std::find_if(water.begin(),water.end(),[](const auto &w){return w.at("status")=="due";});
            if (due==water.end()) p["nextTolerancePenalty"]=.5;
            else {
                const double tolerance=model::cropSpec(p.at("species")).tolerance*(1+p.value("toleranceBonus",0.));
                const double wait=due->at("wait");
                (*due)["wait"]=wait+std::max(0.,tolerance-wait)*.5;
            }
        } else if (kind=="favorable") {
            if (growth>=total || water.at(0).at("status")=="due") continue;
            const double next=std::min(total,growth+total*magnitude);
            bool due=false;
            for (auto &w:water) {
                if (w.at("status")=="future" && w.at("at")<=next) w["status"]="due";
                due|=w.at("status")=="due";
            }
            p["growth"]=next>=total && due?total-1e-7:next;
        } else if (kind=="fertile") p["harvestBonus"]=magnitude*100;
        else if (kind=="season") {
            if (growth>=total) continue;
            p["toleranceBonus"]=magnitude;
        } else throw std::invalid_argument("Unknown agricultural event");
        affected.push_back(p.at("id"));
    }
    event["targetIds"]=affected;
    event["applied"]=true;
    if (!affected.empty()) workforce::publishEvent(game,{{"type","AgriculturalEventApplied"},{"kind",kind},
                                                         {"targets",affected},{"day",game.at("day")}});
}

struct Service {
    workforce::FindCenter find;
    void (*bind)(Json &);
};

inline void reassignFarm(Json &game,Service service) {
    service.bind(game);
    workforce::rebuildTasks(game,service.find);
}

inline void openHiring(Json &game,Service service) {
    game["hiringPaidDay"]=nullptr;
    workforce::rebuildTasks(game,service.find);
    game.at("pauses").push_back("hiring");
}

inline void beginShift(Json &game,Service service) {
    service.bind(game);
    openHiring(game,service);
}

inline bool continuePostgame(Json &game,Service service) {
    if (game.at("result")!="victory" || !game.at("pauses").empty()) return false;
    game["result"]=nullptr;
    game["postgame"]=true;
    game["nightPlan"]=game["dayPlan"]=nullptr;
    beginShift(game,service);
    workforce::publishEvent(game,{{"type","PostgameStarted"}});
    return true;
}

inline void closeNight(Json &game,Service service) {
    if (game.at("time")!=model::calendar::cycleSeconds || workforce::present(game,"raid") || workforce::present(game,"result"))
        throw std::logic_error("Night still active");
    auto &workers=game.at("workers");
    for (const auto &w:workers) if (w.at("status")!="home" && w.at("status")!="gone" &&
        !(w.at("status")=="returning" && !workforce::present(w,"taskId") && !workforce::present(w,"crateId")))
        throw std::invalid_argument("Unresolved overnight job");
    evaluate(game);
    const int day=game.at("day").get<int>()+1;
    game["completedNights"]=game.at("completedNights").get<int>()+1;
    game["time"]=0.;
    game["day"]=day;
    micro::dawn(game);
    workforce::dailyRecord(game);
    retire(game);
    game.at("tutorial")["shownToday"]={{"day",day},{"ids",Json::array()}};
    // Retain final journeys across the calendar boundary. Hiring already
    // excludes people with a live commitment from a previous contract.
    workers.erase(std::remove_if(workers.begin(),workers.end(),[](const auto &w) {
        return w.at("status")!="returning";
    }),workers.end());
    applyWeather(game);
    for (auto key:{"eventPlan","nightPlan","dayPlan"}) game[key]=nullptr;
    // Price the shift against the current terrain before deciding defeat.
    service.bind(game);
    if (workforce::coins(game.at("ledger"))<minimum(game)) {
        game["result"]="defeat";
        workforce::publishEvent(game,{{"type","GameOver"}});
        return;
    }
    if (game.at("completedNights")>=model::calendar::victoryNights && !game.value("postgame",false)) {
        game["result"]="victory";
        workforce::publishEvent(game,{{"type","CampaignWon"}});
        return;
    }
    openHiring(game,service);
    workforce::publishEvent(game,{{"type","Dawn"},{"completedNights",game.at("completedNights")},{"result",nullptr}});
}
} // namespace wild::campaign::dawn
