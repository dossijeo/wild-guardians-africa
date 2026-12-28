#include "harvest.h"
#include "repair.h"
#include "view.h"
#include "wall-stroke.h"
#include <iostream>

using namespace wild::campaign::workforce;

int main() try {
    std::string line;
    while (std::getline(std::cin,line)) {
        auto row = Json::parse(line);
        auto &game = row.at("game");
        if (row.contains("stroke")) {
            const auto &line=row.at("stroke");
            using namespace wild::campaign::walls;
            auto result=Json::array();
            for (const auto &span:stroke(game,line.front(),line.back()))
                result.push_back({span.at[0],span.at[1],span.angle,span.width/wallUnit});
            std::cout << result.dump() << '\n';
            continue;
        }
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
        if (row.contains("powers")) {
            int seq=0;
            auto order=[&](const char *kind,const Json &p) {
                const auto note=power::cast(game,kind,p.at("id"),"order-"+std::to_string(++seq));
                if (!note.empty()) throw std::logic_error(std::string(kind)+": "+note);
            };
            auto &plants=game.at("plants");
            for (const auto &p:plants) order("growth",p);
            grow(game,30.);
            power::elapse(game,30.);
            // Exercise the last crop repeatedly, including exhaustion.
            // A cast with no remaining share may still play its cue.
            Json repeated=Json::array();
            for (int attempt=0;attempt<12;++attempt) {
                auto &target=game.at("plants").back();
                order("growth",target);
                repeated.push_back(std::llround(target.at("nativeGrowthCommitted").get<double>()*1e9));
                power::elapse(game,30.);
            }
            Json growth=Json::array(),paid=Json::array();
            for (const auto &p:plants) {
                growth.push_back(std::llround(p.at("growth").get<double>()*1e6));
                order("multiply",p);
            }
            power::elapse(game,15.);
            if (!game.at("spells").empty()) throw std::logic_error("Power outlived its duration");
            game["day"]=2;
            for (const auto &i:row.at("powers")) {
                Json crate{{"multiplyPower",plants.at(i.get<size_t>()).at("multiplyPower")}};
                paid.push_back(power::settle(game,crate));
            }
            std::cout << Json{{"growth",growth},{"paid",paid},{"repeated",repeated}}.dump() << '\n';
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
            Json result={{"ledger",game.at("ledger")},{"value",value}};
            for (const auto *key:{"blessingBonus","blessingPercent","blessingSourceIds"})
                if (crate.contains(key)) result[key]=crate.at(key);
            std::cout << result.dump() << '\n';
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
        const auto status = hire(game,order,terms,wild::campaign::nearestCenter);
        if (status == HireResult::accepted) {
            const auto once = game;
            if (hire(game,order,terms,wild::campaign::nearestCenter) != HireResult::duplicate || game != once)
                throw std::runtime_error("Replay changed the roster or account");
        } else if (game != initial) throw std::runtime_error("Rejection changed the campaign");
        std::cout << Json{{"accepted",status == HireResult::accepted},{"game",game}}.dump() << '\n';
    }
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
