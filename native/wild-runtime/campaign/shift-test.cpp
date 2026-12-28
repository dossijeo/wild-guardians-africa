#include "cultivation.h"
#include "view.h"
#include <iostream>

using namespace wild::campaign::workforce;

int main() try {
    std::string line;
    while (std::getline(std::cin,line)) {
        auto row = Json::parse(line);
        auto &game = row.at("game");
        if (row.contains("defense")) {
            std::cout << wild::campaign::defenseView(game,wild::campaign::Permissions(game)).dump() << '\n';
            continue;
        }
        if (row.contains("interval")) {
            grow(game,row.at("interval"));
            std::cout << game.at("plants").dump() << '\n';
            continue;
        }
        if (row.contains("pose")) {
            std::cout << model::workerRows(game).dump() << '\n';
            continue;
        }
        const auto initial = game;
        const HireOrder order{row.at("id"), row.at("crew").get<Crew>(), row.at("extra"), row.at("center")};
        const Terms terms{row.at("young"), row.at("older"), row.at("dailyRun")};
        const auto status = hire(game,order,terms);
        if (status == HireResult::accepted) {
            const auto once = game;
            if (hire(game,order,terms) != HireResult::duplicate || game != once)
                throw std::runtime_error("Replay changed the roster or account");
        } else if (game != initial) throw std::runtime_error("Rejection changed the campaign");
        std::cout << Json{{"accepted",status == HireResult::accepted},{"game",game}}.dump() << '\n';
    }
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
