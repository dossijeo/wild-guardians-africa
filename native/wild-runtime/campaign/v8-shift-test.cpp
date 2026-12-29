#include "../campaign-physics/shell/v8-session.h"
#include "../campaign-physics/local-transport.h"
#include "world-sites.h"
#include "shift.h"
#include "arrival.h"
#include "view.h"
#include "session-probe.h"
#include "preparation-clock-test.h"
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

// Tutorial text is a transition. A record is an event and must occur
// exactly once. Rebuild the state consumed by the UI from those two channels.
class LessonObserver {
    Json state = Json::object();
  public:
    void compare(const Json &observations,const Json &reply,const Json &view) {
        state["value"] = nullptr;
        state["profileRecords"] = Json::array();
        for (const auto &event : observations) {
            const auto &type = event.at("type");
            if (type=="profile") state.at("profileRecords").push_back(event.at("value"));
            if (type=="tutorialResult") state.at("value") = event.at("value");
            if (type=="transition") {
                if (event.at("field")=="tutorial.presentation") state["presentation"]=event.at("value");
                if (event.at("field")=="tutorial.hiringNarration") state["hiringNarration"]=event.at("value");
            }
        }
        auto expected=reply.at("tutorial");
        // live-engine translates the presentation, but tutorialPresent's
        // return value still carries the original Spanish catalog text.
        // Verify both languages before comparing the localized native value.
        auto &value=expected.at("value");
        if (value.is_object() && value.contains("text") && expected.at("presentation").is_object()) {
            const auto &shown=expected.at("presentation");
            auto key=value.at("id").get<std::string>();
            if (value.contains("variant")) key+=":"+value.at("variant").get<std::string>();
            const auto catalog=Json::parse(model::lessonData);
            if (value.at("id")!=shown.at("id") || value.at("text")!=catalog.at("messages").at(key).at("text") ||
                (shown.at("text")!=value.at("text") && shown.at("text")!=catalog.at("english").at(key)))
                throw std::runtime_error("Unexpected tutorial translation: "+key);
            value["text"]=shown.at("text");
        }
        if (state!=expected)
            throw std::runtime_error("Tutorial mismatch: "+Json::diff(state,expected).dump().substr(0,600));
        if (view.at("pauses")!=reply.at("pauses")) throw std::runtime_error("Tutorial pause changed");
    }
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
    const Json options = {{"enabled",true},{"language","es"},{"seen",Json::array()}};
    const Json start{{"action","start"},{"snapshot",worldSites[0][0]},
                     {"nativeAnimals",1},{"traceImpact",1},{"impactMetadataOnly",1},{"tutorial",options}};
    std::unique_ptr<test::SessionProbe> play;
    LessonObserver lessons;
    auto compare = [&](const Json &input,Json reply) {
        if (!play) return;
        auto native=play->send(input);
        // The original client obtained these offers directly from the
        // catalog and snapshot. Compare their values alongside shared fields.
        auto &offer=reply.at("defense");
        offer["fieldGestures"]=true;
        for (const auto &crop:model::crops) offer["seedPrices"].push_back(crop.cost);
        if (reply.at("extra")==true) {
            const auto snapshot=save();
            offer["extraReserve"]=dawn::startupCost(snapshot);
            for (const auto &s:snapshot.at("structures"))
                if (s.at("kind")=="center" && s.at("status")=="intact")
                    offer["staffCenters"].push_back(Json::array({s.at("id"),s.at("x"),s.at("z"),1.8,true}));
        }
        for (auto key : {"day","time","money","hiring","workers","extra","wages","placed","energy","defense"})
            if (native.at(key)!=reply.at(key))
                throw std::runtime_error(std::string("Opening ")+input.at("action").get<std::string>()+" "+key+
                    ": "+Json::diff(native.at(key),reply.at(key)).dump().substr(0,350));
        lessons.compare(play->observations,reply,native);
    };
    if (argc==2 || std::string(argv[2])=="--replay") {
        test::preparationClock(start,send,false); // Legacy JavaScript reference still advances before placement.
        pipe.close();
        pipe.openAt(std::filesystem::u8path(argv[1]));
        auto repeat = start;
        repeat["tutorial"]["language"] = "en";
        repeat["tutorial"]["seen"] = Json::array({"retired","basic.complete","basic.complete"});
        test::SessionProbe replay(repeat);
        LessonObserver reader;
        reader.compare(replay.observations,send(repeat),replay.initial);
        for (const auto &action : {"tutorialPresent","tutorialSkip","tutorialUpdate","tutorialSkip"}) {
            const Json command{{"action",action}};
            auto view = replay.send(command);
            reader.compare(replay.observations,send(command),view);
        }
        replay.close();
        pipe.close();
        pipe.openAt(std::filesystem::u8path(argv[1]));
        play=std::make_unique<test::SessionProbe>(start);
        auto &fresh=*play;
        lessons.compare(fresh.observations,send(start),fresh.initial);
        auto check = [&](const Json &command) {
            auto view = fresh.send(command);
            lessons.compare(fresh.observations,send(command),view);
        };
        check({{"action","tutorialSkip"}});
        check({{"action","tutorialPresent"}});
        check({{"action","tutorialUpdate"},{"narrating","basic.introduction"}});
        check({{"action","tutorialDismiss"},{"messageId","basic.center"}});
        check({{"action","tutorialDismiss"},{"messageId","basic.introduction"},{"variant","stale"}});
        check({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
        check({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
        check({{"action","tutorialPresent"}});
        check({{"action","tutorialDismiss"},{"messageId","basic.center"},{"automatic",true}});
        check({{"action","tutorialUpdate"}});
        std::cout << "Native tutorial: 16 English and Spanish responses matched\n";
    } else {
        send(start);
        send({{"action","tutorialDismiss"},{"messageId","basic.introduction"}});
    }
    const Json recommended{{"action","recommended"}};
    compare(recommended,send(recommended));
    const auto guide = send({{"action","tutorialGuide"},{"toolKind","plant"}});
    const auto &p = guide.at("guide").at("target").at("position");
    if (play) {
        const auto target=play->guide("plant");
        if (target.is_null() || target.at("position").at(0)!=p.at(0) || target.at("position").at(2)!=p.at(2) ||
            std::abs(target.at("position").at(1).get<double>()-p.at(1).get<double>())>1e-4)
            throw std::runtime_error("Plant hand target changed: "+target.dump()+" vs "+p.dump());
    }
    const Json plant{{"action","plant"},{"x",p.at(0)},{"z",p.at(2)},{"crop",0}};
    const auto site=send(plant);
    compare(plant,site);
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
        const Json command{{"action",extra ? "extra" : "hire"},{"crew",crew}};
        auto reply = send(command);
        if (play) {
            compare(command,reply);
            play->close();
            play.reset();
            std::cout << "Center, first crop and hire matched without restoring a checkpoint\n";
        }
        {
            test::SessionProbe session({{"action","start"},{"snapshot",before.dump()},
                {"traceImpact",1},{"nativeAnimals",1},{"impactMetadataOnly",1},{"tutorial",options}});
            LessonObserver reader;
            auto initial = session.observations;
            auto native = session.send(command);
            initial.insert(initial.end(),session.observations.begin(),session.observations.end());
            reader.compare(initial,reply,native);
            test::verifyHire(native,reply);
            const auto &actors = native.at("actors");
            // Live movement clips require route acquisition, which is not
            // resumed from a foreign checkpoint by the native planner yet.
            const auto rejected = session.send({{"action","extra"},{"crew",{999,0,0,0}}});
            if (rejected.at("workers") != native.at("workers") || rejected.at("money") != native.at("money") ||
                rejected.at("actors") != actors || rejected.at("elapsed") != native.at("elapsed"))
                throw std::runtime_error("Rejected order changed the live campaign");
            bool refusal = false;
            for (const auto &event : session.observations)
                if (event.at("type") == "commandResult" && event.at("action") == "extra")
                    refusal = event.at("note") == "rejected";
            if (!refusal) throw std::runtime_error("Missing refusal effect");
            session.close();
        }
        auto after = save();
        if (!extra) {
            // A save loader need not preserve insertion order. Even if the
            // queued workers come first, the occupied doorway stays occupied.
            auto shuffled = after;
            auto &workers = shuffled.at("workers");
            std::reverse(workers.begin(),workers.end());
            test::SessionProbe restored({{"action","start"},{"snapshot",shuffled.dump()}});
            const auto &actors = restored.initial.at("actors");
            if (actors.size()!=1 || actors.at(0).at(0)!=reply.at("actors").at(0).at(0))
                throw std::runtime_error("Queued worker displaced the doorway occupant");
            restored.close();
        }
        if (argc==3 && std::string(argv[2])=="--replay") {
            Json replay{{"snapshot",before},{"command",command},{"reply",reply}};
            std::cout << "REPLAY " << replay.dump() << '\n';
        }
        const auto &ids = after.at("commandIds");
        if (ids.size() != before.at("commandIds").size()+1)
            throw std::runtime_error("Reference rejected order: " + reply.value("note",""));
        std::string center;
        for (const auto &s : before.at("structures"))
            if (s.at("kind") == "center" && s.at("status") == "intact") { center = s.at("id"); break; }
        HireOrder order{ids.back(),crew,extra,center};
        const auto previous = before.at("workers").size();
        if (hire(before,order,terms,wild::campaign::nearestCenter) != HireResult::accepted)
            throw std::runtime_error("Native hire rejected");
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
        // This fixture has a living crop and the legacy client uses this
        // fixed calendar. The native client receives both in its view.
        reply["suggestPlanting"]=false;
        reply["shiftEnds"]=terms.ends;
        reply["dayClock"]={model::calendar::dawnMinute,model::calendar::cycleSeconds};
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
