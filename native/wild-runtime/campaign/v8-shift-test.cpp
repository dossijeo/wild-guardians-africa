#include "../campaign-physics/shell/v8-session.h"
#include "../campaign-physics/local-transport.h"
#include "world-sites.h"
#include "shift.h"
#include "arrival.h"
#include "view.h"
#include "../campaign-physics/frame-writer.h"
#include <chrono>
#include <filesystem>
#include <iostream>

using namespace wild::campaign;
using namespace wild::campaign::workforce;

struct StagedReference : V8Session {
    StagedReference(const std::filesystem::path &root, const std::filesystem::path &parent)
        : V8Session(root, std::filesystem::is_directory(root / "motion-packs") ? root : parent) {}
};

int main(int argc, char **argv) try {
    if (argc != 2 && argc != 3) throw std::invalid_argument("Expected installed engine directory");
    LocalTransport<StagedReference> pipe;
    pipe.openAt(std::filesystem::u8path(argv[1]));
    auto send = [&](const Json &input) {
        pipe.send(input.dump());
        const auto limit = std::chrono::steady_clock::now() + std::chrono::seconds(60);
        std::string wire;
        while (!pipe.poll(wire)) {
            if (std::chrono::steady_clock::now() > limit) throw std::runtime_error("Campaign timed out");
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
        }
        auto reply = Json::parse(wire);
        if (reply.contains("error")) throw std::runtime_error(reply.at("error").get<std::string>());
        pipe.captureFrame(reply); // An empty impact set carries no pose body.
        return reply;
    };
    auto save = [&] {
        auto result = send({{"action","save"}});
        if (!result.contains("save")) throw std::runtime_error("No checkpoint: " + result.value("note",""));
        return Json::parse(result.at("save").get_ref<const std::string &>());
    };
    send({{"action","start"}, {"snapshot",worldSites[0][0]},
          {"nativeAnimals",1}, {"traceImpact",1}, {"impactMetadataOnly",1},
          {"tutorial",{{"enabled",true},{"language","es"},{"seen",Json::array()}}}});
    send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
    send({{"action","recommended"}});
    const auto guide = send({{"action","tutorialGuide"},{"toolKind","plant"}});
    const auto &p = guide.at("guide").at("target").at("position");
    const auto site = send({{"action","plant"},{"x",p.at(0)},{"z",p.at(2)},{"crop",0}});
    if (!site.at("hiring").get<bool>()) throw std::runtime_error("Hiring did not open");
    const auto terms = model::terms;
    if (site.at("wages") != Json::array({terms.young,terms.older})) throw std::runtime_error("Wages differ");
    if (argc == 3 && std::string(argv[2]) == "--route") {
        auto first = send({{"action","hire"},{"crew",{1,1,1,1}}});
        send({{"action","tutorialDismiss"},{"messageId","basic.work"}});
        double minDistance = std::numeric_limits<double>::infinity();
        std::unordered_map<std::string,std::pair<double,double>> entry;
        std::unordered_set<std::string> departed;
        unsigned contacts = 0, onPath = 0, samples = 0;
        auto inspect = [&](const Json &reply) {
            if (reply.at("workers") != 4) throw std::runtime_error("Roster size changed");
            const auto &actors = reply.at("actors");
            ++samples;
            std::cout << "WALK " << reply.at("elapsed") << ' ' << actors.dump() << '\n';
            for (size_t i = 0; i < actors.size(); ++i) {
                const auto &a = actors.at(i);
                const auto &id = a.at(0).get_ref<const std::string &>();
                const auto x = a.at(3).get<double>(), z = a.at(4).get<double>();
                const auto &origin = entry.emplace(id,std::make_pair(x,z)).first->second;
                if (std::hypot(x-origin.first,z-origin.second) > 2*model::workerRadius && departed.insert(id).second)
                    std::cout << "Cleared " << id << " at " << reply.at("elapsed") << '\n';
                for (size_t j = 0; j < i; ++j) {
                    const auto &b = actors.at(j);
                    const double d = std::hypot(a.at(3).get<double>()-b.at(3).get<double>(),
                                                a.at(4).get<double>()-b.at(4).get<double>());
                    minDistance=std::min(minDistance,d);
                    if (d+1e-6 < model::workerRadius*2) {
                        ++contacts;
                        if (a.at(6) != 0 || b.at(6) != 0) ++onPath;
                    }
                }
            }
        };
        inspect(first);
        for (int i=1;i<=720;i++) {
            auto step=send({{"action","advance"},{"requestId",i},{"seconds",.25}});
            inspect(step);
            if (!step.at("pauses").empty()) { std::cout << "Pause " << step.at("pauses") << '\n'; break; }
        }
        std::cout << "CHECKPOINT " << save().dump() << '\n';
        std::cout << "samples=" << samples << " visible=" << entry.size() << " departed=" << departed.size() << " minimum=" << minDistance
                  << " contacts=" << contacts << " animatedContacts=" << onPath << '\n';
        if (first.at("actors").size() != 1 || contacts || samples != 721 || departed.size() != 4)
            throw std::runtime_error("Worker arrival regression");
        return 0;
    }
    auto exercise = [&](Crew crew, bool extra) {
        auto before = save();
        const auto reply = send({{"action",extra ? "extra" : "hire"},{"crew",crew}});
        auto after = save();
        const auto &ids = after.at("commandIds");
        if (ids.size() != before.at("commandIds").size()+1)
            throw std::runtime_error("Reference rejected order: " + reply.value("note",""));
        std::string center;
        for (const auto &s : before.at("structures"))
            if (s.at("kind") == "center" && s.at("status") == "intact") { center = s.at("id"); break; }
        HireOrder order{ids.back(),crew,extra,center};
        const auto previous = before.at("workers").size();
        if (hire(before,order,terms) != HireResult::accepted) throw std::runtime_error("Native hire rejected");
        Arrivals arrivals;
        std::uint64_t nextBody = 1;
        auto &workers = before.at("workers");
        for (size_t i = 0; i < previous; ++i) arrivals.restore(workers.at(i), nextBody);
        for (size_t i = previous; i < workers.size(); ++i)
            if (workers.at(i).at("status") == "arriving") arrivals.request(workers.at(i));
        arrivals.admit(workers,nextBody);
        // Route acquisition belongs to the navigation planner. Check its
        // physical precondition separately from the contract data.
        for (size_t i=previous; i<workers.size(); ++i) {
            auto &w = after.at("workers").at(i);
            const auto id = w.at("id").get<std::string>();
            const auto marker = w.at("nativeRouteAdmission").get<std::string>();
            if (marker != "pending-farm-arrival-resources" && marker != "native-farm-arrival")
                throw std::runtime_error("Unexpected routing state " + marker);
            if (arrivals.pending(id) && marker != "pending-farm-arrival-resources")
                throw std::runtime_error("Route acquired without a body");
            w.erase("nativeRouteAdmission");
        }
        bool matches = true;
        for (auto key : {"workers","people","hiringSelection","hiringPaidDay","initialPreparation",
                         "tasks","rng","dayPlan","nextId","ledger","commandIds","awakenings"}) {
            if (before.at(key) != after.at(key)) {
                std::cerr << "Mismatch " << key << "\n" << Json::diff(before.at(key),after.at(key)).dump().substr(0,750) << '\n';
                matches = false;
            }
        }
        const auto rows = arrivals.visibleRows(before);
        if (rows != reply.at("actors")) {
            std::cerr << "Worker rows " << Json::diff(rows,reply.at("actors")).dump().substr(0,600) << '\n';
            matches = false;
        }
        // Use the acknowledged pause owners after the tutorial handles this command.
        // The funding and character rows come from the C++ transaction.
        before["pauses"] = after.at("pauses");
        auto projection = workdayView(before, rows);
        FrameWriter writer;
        FrameReader reader;
        const auto packet = writer.write(projection.dump());
        if (!reader.append(packet.data(),packet.size()) || !reader.ready())
            throw std::runtime_error("Native view frame rejected");
        const auto decoded = Json::parse(reader.json());
        for (auto it = decoded.begin(); it != decoded.end(); ++it) {
            if (it.value() != reply.at(it.key())) {
                std::cerr << "View " << it.key() << " " << Json::diff(it.value(),reply.at(it.key())).dump().substr(0,600) << '\n';
                matches = false;
            }
        }
        if (!matches) throw std::runtime_error("V8/native contract mismatch");
        std::cout << (extra ? "Additional" : "Initial") << " hire matched, workers=" << reply.at("workers")
                  << " money=" << reply.at("money") << '\n';
    };
    exercise({1,1,1,1},false);
    send({{"action","tutorialDismiss"},{"messageId","basic.work"}});
    for (int i=1;i<=8;i++) send({{"action","advance"},{"requestId",i},{"seconds",.25}});
    exercise({0,1,0,1},true);
    pipe.close();
    return 0;
} catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
}
