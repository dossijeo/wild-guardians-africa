#include "harvest.h"
#include "repair.h"
#include "view.h"
#include <iostream>

using namespace wild::campaign::workforce;

int main() try {
    std::string line;
    while (std::getline(std::cin,line)) {
        auto row = Json::parse(line);
        auto &game = row.at("game");
        if (row.contains("health")) {
            auto &center=row.at("center");
            auto prices=Json::array();
            for (const auto &hp:row.at("health")) {
                center["hp"]=hp;
                prices.push_back(repairPrice(center));
            }
            std::cout << prices.dump() << '\n';
            continue;
        }
        if (row.contains("defense")) {
            std::cout << wild::campaign::defenseView(game,wild::campaign::Permissions(game)).dump() << '\n';
            continue;
        }
        if (row.contains("delivery")) {
            auto &w=game.at("workers").front();
            const auto before=coins(game.at("ledger"));
            reap(game,w,game.at("plants").front());
            auto &crate=cargo(game,w);
            const auto value=crate.at("value");
            if (coins(game.at("ledger"))!=before) throw std::logic_error("Payment before arrival");
            auto other=w;
            other["id"]="worker-999";
            bool rejected=false;
            try { deliver(game,other,crate); } catch (const std::logic_error &) { rejected=true; }
            if (!rejected || coins(game.at("ledger"))!=before) throw std::logic_error("Foreign delivery");
            deliver(game,w,crate);
            const Json paid=game;
            rejected=false;
            try { deliver(game,w,crate); } catch (const std::logic_error &) { rejected=true; }
            if (!rejected || paid!=game) throw std::logic_error("Duplicate settlement");
            std::cout << Json{{"ledger",game.at("ledger")},{"value",value}}.dump() << '\n';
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
