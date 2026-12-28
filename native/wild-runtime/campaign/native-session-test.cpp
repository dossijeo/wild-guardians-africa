#include "session-probe.h"
#include "world-sites.h"
#include "../world-terrain-state.h"
#include <iostream>
#include <fstream>
#include <set>

using Json = nlohmann::json;
using namespace wild::campaign;
extern "C" int spatial_body_count();

int main(int argc,char **argv) try {
    std::set<std::string> sessions;
    for (int biome=0; biome<6; ++biome) for (int culture=0; culture<5; ++culture) {
        const std::string scene = worldSites[biome][culture];
        const auto state = Json::parse(scene);
        const auto openingMoney = std::stoll(state.at("ledger").at("balance").at("n").get<std::string>());
        const bool returning = (biome+culture)%2!=0;
        const Json seen = returning ? Json::array({"basic.complete"}) : Json::array();
        const Json options{{"enabled",true},{"language",returning?"en":"es"},{"seen",seen}};
        test::SessionProbe session({{"action","start"},{"snapshot",scene},{"tutorial",options},
                                    {"nativeAnimals",1},{"traceImpact",1},{"impactMetadataOnly",1}});
        bool collision = false;
        try { NativeSession competing({},{}); }
        catch (const std::logic_error &) { collision=true; }
        if (!collision) throw std::runtime_error("Overlapping owner accepted");
        bool overwritten = false;
        try { wild::terrain::World preview(wild::terrain::World::Use::Frame); }
        catch (const std::logic_error &) { overwritten=true; }
        if (!overwritten) throw std::runtime_error("Preview would reset campaign terrain");
        const auto &view = session.initial;
        const auto &owners = view.at("impactOwners");
        if (!sessions.emplace(owners.at("session").get<std::string>()).second ||
            owners.at("seq") != 1 || view.at("day") != state.at("day") || view.at("money") != openingMoney ||
            view.at("elapsed") != state.at("elapsed") || !view.at("actors").empty() ||
            !view.at("defense").at("canCenter").get<bool>()) throw std::runtime_error("Invalid initial view");
        auto find = [&](const char *type,const char *field) -> Json {
            for (const auto &event : session.observations)
                if (event.at("type")==type && event.value("field","")==field) return event.at("value");
            throw std::runtime_error(std::string("Missing tutorial event: ") + type + " " + field);
        };
        auto introduction = find("transition","tutorial.presentation");
        if (introduction.at("id")!="basic.introduction" || introduction.at("canSkip")!=returning ||
            introduction.at("text").empty()) throw std::runtime_error("Wrong introduction");
        session.send({{"action","tutorialSkip"}});
        if (find("tutorialResult","")!=returning) throw std::runtime_error("Invalid skip");
        if (!returning) {
            session.send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
            if (find("profile","")!="basic.introduction" ||
                find("transition","tutorial.presentation").at("id")!="basic.center")
                throw std::runtime_error("Missing center lesson");
            session.send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
            if (find("tutorialResult","")!=false) throw std::runtime_error("Stale dismissal accepted");
        } else if (!find("transition","tutorial.presentation").is_null())
            throw std::runtime_error("Skipped lesson still visible");
        const auto rejected = session.send({{"action","hire"},{"crew",{1,1,1,1}}});
        if (rejected.at("workers") != 0 || rejected.at("money") != openingMoney)
            throw std::runtime_error("Hire without center changed the world");
        const auto label=std::to_string(biome)+"/"+std::to_string(culture);
        const auto spot=session.guide("center");
        if (returning!=spot.is_null()) throw std::runtime_error("Center guide: "+label);
        const auto center=session.send({{"action","recommended"}});
        if (!center.at("center").get<bool>()) throw std::runtime_error("Center rejected: "+label);
        const auto repeat=session.send({{"action","recommended"}});
        if (repeat.at("money")!=center.at("money") || repeat.at("placed")!=center.at("placed"))
            throw std::runtime_error("Overlapping centers: "+label);
        if (!returning) {
            auto target=session.guide("plant");
            if (target.is_null()) throw std::runtime_error("Missing field: "+label);
            const auto &p=target.at("position");
            auto site=session.send({{"action","plant"},{"crop",0},{"x",p.at(0)},{"z",p.at(2)}});
            if (site.at("hiring")!=true || site.at("placed").at("plants").size()!=1)
                throw std::runtime_error("Cannot sow on guide: "+label);
            auto first=session.send({{"action","hire"},{"crew",{1,1,1,1}}});
            if (first.at("workers")!=4 || first.at("actors").size()!=1 || first.at("hiring")!=false ||
                !first.at("pauses").empty()) throw std::runtime_error("Failed opening hire: "+label);
        }
        session.close();
        if (spatial_body_count()) throw std::runtime_error("Native bodies survived shutdown");
    }
    // Replay checkpoints captured by the V8 oracle on a different architecture.
    // The target only needs a data file, never a JS runtime or a user profile.
    if (argc==2) {
        std::ifstream input(argv[1]);
        const auto cases = Json::parse(input);
        if (!cases.is_array() || cases.size()!=2 || cases.at(0).at("command").at("action")!="hire" ||
            cases.at(1).at("command").at("action")!="extra")
            throw std::runtime_error("Incomplete reference replay");
        for (const auto &row : cases) {
            test::SessionProbe session({{"action","start"},{"snapshot",row.at("snapshot").dump()}});
            test::verifyHire(session.send(row.at("command")),row.at("reply"));
            session.close();
            if (spatial_body_count()) throw std::runtime_error("Leaked worker after replay");
        }
        std::cout << "Native replay: 2 V8 checkpoints matched\n";
    } else if (argc!=1) throw std::runtime_error("Expected at most one replay file");
    std::cout << "Native thread: " << sessions.size() << " starts, rejected orders and drains passed\n";
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
