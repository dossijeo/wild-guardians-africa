#include "raid-calendar.h"
#include "dawn.h"
#include <iostream>

using namespace wild::campaign;

int main() try {
    using workforce::Json;
    for (const int day:{1,99,100}) for (const bool postgame:{false,true})
    for (const bool withCenter:{false,true}) for (const int delta:{-1,0}) {
        Json state={{"time",600},{"elapsed",day*600},{"day",day},{"completedNights",day-1},{"sequence",1},
                    {"postgame",postgame},{"raid",nullptr},{"result",nullptr},{"events",Json::array()},
                    {"workers",Json::array()},{"plants",Json::array()},{"crates",Json::array()},{"spells",Json::array()},
                    {"structures",Json::array()},{"tasks",Json::array()},{"tutorial",Json::object()},
                    {"eventPlan",nullptr},{"pauses",Json::array()},{"awakenings",{{"enabled",false}}}};
        if (withCenter) state.at("structures").push_back({{"id","structure-1"},{"kind","center"},{"status","intact"},{"hp",600}});
        state["ledger"]={{"balance",{{"n",std::to_string(dawn::minimum(state)+delta)},{"d","1"}}}};
        // Calendar fixture without fields, drops or a spatial world.
        dawn::closeNight(state,{nearestCenter,[](Json &empty) {
            if (!empty.at("plants").empty() || !empty.at("crates").empty())
                throw std::logic_error("Expected an empty farm");
        }});
        const bool loss=delta<0,won=!loss && day==100 && !postgame;
        if (state.at("day")!=day+1 || state.at("completedNights")!=day || state.at("time")!=0 ||
            state.at("events").back().at("type")!=(loss?"GameOver":won?"CampaignWon":"Dawn") ||
            workforce::contains(state.at("pauses"),"hiring")!=(withCenter && !loss && !won))
            throw std::logic_error("Incorrect campaign outcome");
    }
    {
        Json game={{"plants",Json::array()},{"crates",Json::array()},
                   {"structures",Json::array({{{"kind","center"},{"status","intact"}},
                                               {{"kind","wall"},{"status","intact"},{"hp",40},{"maxHp",100},{"cost",10}}})}};
        const int wages=std::min(workforce::model::terms.young,workforce::model::terms.older);
        const int seed=dawn::cheapestSeed();
        auto &wall=game.at("structures").back();
        if (dawn::minimum(game)!=wages+std::max(0,seed-4)) throw std::logic_error("Missed partial refund");
        wall["hp"]=100;
        if (dawn::minimum(game)!=wages+std::max(0,seed-10)) throw std::logic_error("Refund also paid payroll");
        wall["status"]="ruined";
        if (dawn::minimum(game)!=wages+seed) throw std::logic_error("Spent ruined wall");
        wall["status"]="intact";
        game.at("structures").front()["status"]="ruined";
        if (dawn::minimum(game)!=wages+seed+workforce::model::centerPrice)
            throw std::logic_error("Counted unavailable salvage");
    }
    std::string line;
    while (std::getline(std::cin,line)) {
        auto game=Json::parse(line);
        try {
            if (game.contains("score")) {
                const auto &r=game.at("score");
                auto summary=dawn::scores(r,game.at("day"),game.at("active"),activeCenter(game)!=nullptr,
                                          double(workforce::coins(game.at("ledger"))));
                dawn::retire(game);
                const auto minimum=dawn::minimum(game);
                dawn::applyWeather(game);
                const auto resolved=game;
                dawn::applyWeather(game);
                if (game!=resolved) throw std::logic_error("Weather applied twice");
                std::cout << Json{{"summary",summary},{"minimum",minimum},{"rng",game.at("rng")},{"plants",game.at("plants")},
                    {"crates",game.at("crates")},{"eventPlan",game.at("eventPlan")}}.dump() << '\n';
                continue;
            }
            if (game.contains("dayPlan")) {
                raids::planDayAttack(game);
                const auto pending=game;
                raids::planDayAttack(game);
                if (game!=pending) throw std::logic_error("Day group rerolled");
                raids::startNight(game);
                const auto committed=game;
                raids::startNight(game);
                if (game!=committed) throw std::logic_error("Night group rerolled");
                std::cout << Json{{"dayPlan",game.at("dayPlan")},{"nightPlan",game.at("nightPlan")},
                    {"rng",game.at("rng")},{"eventPlan",game.at("eventPlan")},{"events",game.at("events").size()}}.dump() << '\n';
                continue;
            }
            const auto draft=raids::prepare(game);
            game["nightPlan"]=draft.plan;
            game["raidPressureMemory"]=draft.memory;
            game["rng"]=draft.rng;
            const auto stable=raids::prepare(game);
            if (draft.plan!=stable.plan || draft.memory!=stable.memory || draft.rng!=stable.rng)
                throw std::logic_error("Night rolled twice");
            std::cout << Json{{"plan",draft.plan},{"memory",draft.memory},{"rng",draft.rng}}.dump() << '\n';
        } catch (const std::invalid_argument &) {
            std::cout << "null\n";
        }
    }
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
