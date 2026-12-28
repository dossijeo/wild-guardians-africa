#include "raid-calendar.h"
#include <iostream>

using namespace wild::campaign;

int main() try {
    using workforce::Json;
    std::string line;
    while (std::getline(std::cin,line)) {
        auto game=Json::parse(line);
        try {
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
