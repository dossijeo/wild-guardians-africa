// Standalone QA only. The player observes WGP1 views and submits ordinary orders.
// Link with the campaign and spatial archives from the target build. Never ship this driver.
#include "campaign-physics/frame-reader.h"
#include "campaign/native-session.h"
#include "world-sites.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <json.hpp>
#include <set>
#include <stdexcept>
#include <vector>
using namespace wild::campaign;
using J = nlohmann::json;
using Clock = std::chrono::steady_clock;
// Destroy the session and its spatial handles before Android tears down global registries.
class VirtualPlayer {
    J view;
    std::unique_ptr<NativeSession> session;
    unsigned seq = 0;
    int64_t accepted = 0;
    unsigned issued = 0;
    std::vector<double> timings;
    std::string prefix;
    std::set<std::string> actors;
    void require(bool test, const std::string &what) {
        if (!test)
            throw std::runtime_error(what);
    }
    bool send(J input, bool allowedFailure = false) {
        ++issued;
        auto t = Clock::now();
        std::string_view data;
        try {
            data = session->submit(input.dump());
        } catch (...) {
            std::cerr << "failed " << input.dump().substr(0, 200) << std::endl;
            throw;
        }
        const auto cost = std::chrono::duration<double, std::milli>(Clock::now() - t).count();
        FrameReader reader;
        require(reader.append(data.data(), data.size()) && reader.ready(), "WGP1");
        view = J::parse(reader.json());
        require(!view.contains("error"), "error reply " + view.value("error", std::string{}));
        if (input.at("action") == "advance") {
            if (cost >= 100)
                std::cout << "slow " << view.at("day") << " " << view.at("time") << " ms " << cost << " raid "
                          << view.at("raid") << " workers " << view.at("workers") << " kinds "
                          << view.at("defense").at("beasts").size() << std::endl;
            timings.push_back(cost);
            auto &ack = view.at("advanceAck");
            require(ack.at("requestId") == seq && ack.at("inputMicrosConsumed") <= 250000, "ack");
            accepted += ack.at("inputMicrosConsumed").get<int64_t>();
            require(ack.at("inputMicrosConsumed") > 0 || !view.at("pauses").empty() ||
                        !view.at("result").is_null() || ack.value("inputStopReason", "") == "raid-entry",
                    "clock");
        }
        const auto note = view.value("note", std::string{});
        if (!allowedFailure && !note.empty())
            throw std::runtime_error(input.at("action").get<std::string>() + " " + note);
        return note.empty();
    }
    void start(const std::string &save) {
        session.reset();
        session = std::make_unique<NativeSession>("engine", ".");
        seq = 0;
        send({{"action", "start"}, {"snapshot", save}, {"musicEvents", 1}});
    }
    void checkpoint(const std::string &suffix, bool restore = false) {
        const auto old = view;
        send({{"action", "save"}});
        auto data = view.at("save").get<std::string>();
        const auto name = prefix + "-" + suffix + ".json";
        const auto tmp = name + ".partial";
        std::ofstream out(tmp, std::ios::binary);
        out << data;
        out.close();
        require(out.good(), "save write");
        require(std::rename(tmp.c_str(), name.c_str()) == 0, "save publication");
        if (suffix.rfind("raid", 0) == 0) {
            auto slot = J::parse(data);
            for (auto &a : slot.at("raid").at("animals"))
                if (actors.insert(a.at("species")).second)
                    std::cout << "species " << suffix << " " << a.at("species") << std::endl;
        }
        if (!restore)
            return;
        start(data);
        for (auto k : {"day", "time", "money", "hiring", "raid", "workers", "placed"})
            require(old.at(k) == view.at(k), std::string("reopen changed ") + k);
    }
    void payroll() {
        if (view.at("hiring") == false)
            return;
        if (!send({{"action", "hire"}, {"crew", {0, 0, 2, 0}}}, true))
            send({{"action", "hire"}, {"crew", {0, 0, 1, 0}}});
        require(view.at("hiring") == false, "still hiring");
    }
    void plant() {
        if (!view.at("center").get<bool>())
            send({{"action", "recommended"}});
        auto &center = view.at("placed").at("structures").back();
        const double x = center.at("x"), z = center.at("z");
        if (view.at("defense").at("canRepair") == true && center.at("hp") < 490 && center.at("hp") > 0) {
            auto &jobs = view.at("defense").at("repairs");
            if (!jobs.empty())
                send({{"action", "repair"}, {"targetId", jobs.back().at(0)}}, true);
        }
        for (double row : {6., 8.5, 11., -6., -8.5})
            for (double col : {-.5, 2., -3., 4.5, -5.5}) {
                if (view.at("defense").at("crops").size() >= 9 || view.at("money") < 48)
                    return;
                if (!send({{"action", "plant"},
                           {"crop", view.at("money") < 140 ? 0 : 1},
                           {"x", x + col},
                           {"z", z + row}},
                          true))
                    continue;
                const J id = view.at("defense").at("crops").back().at(0);
                payroll();
                send({{"action", "multiply"}, {"targetId", id}});
            }
    }

  public:
    int run(int argc, char **argv) try {
        if (argc < 3 || argc > 4)
            return 2;
        prefix = argv[1];
        const int budget = std::stoi(argv[2]);
        std::string state = worldSites[0][0];
        if (argc == 4) {
            std::ifstream input(argv[3], std::ios::binary);
            require(input.good(), "missing input");
            state.assign(std::istreambuf_iterator<char>(input), {});
        }
        start(state);
        int completed = view.at("nights");
        if (argc == 4 && completed == 100) {
            require(view.at("day") == 101 && view.at("time") == 0 && view.at("hiring") == true &&
                        view.at("result").is_null() && view.at("music").at("act") == 0,
                    "invalid postgame save");
            const auto balance = view.at("money").get<int>();
            payroll();
            const auto paid = view.at("money").get<int>();
            require(paid < balance && view.at("workers") == 2, "postgame payroll");
            for (int i = 0; i < 20; ++i)
                send({{"action", "advance"}, {"requestId", ++seq}, {"seconds", .25}, {"micros", 250000}});
            require(accepted == 5000000 && view.at("time") == 5 && view.at("money") == paid,
                    "postgame clock");
            checkpoint("continued", true);
            require(view.at("hiring") == false && view.at("music").at("act") == 0, "replay on reopen");
            std::cout << "POSTGAME " << balance << " -> " << paid << " at 5s reloaded" << std::endl;
            return 0;
        }
        require(completed >= 0 && completed < 100 && view.at("day") == completed + 1 &&
                    view.at("time") == 0 && view.at("result").is_null(),
                "expected new day");
        require(argc == 4 || (completed == 0 && view.at("money") == 1500), "not a fresh campaign");
        std::cout << "START nights=" << completed << " coins=" << view.at("money")
                  << " resume=" << (argc == 4) << std::endl;
        if (argc == 3)
            checkpoint("start");
        const auto begin = Clock::now();
        for (;;) {
            int day = view.at("day");
            require(day == completed + 1 && view.at("time") == 0, "dawn sequence");
            const auto initial = std::llround(view.at("elapsed").get<double>() * 1000000);
            const auto prior = accepted;
            const auto count = issued;
            payroll();
            plant();
            if (day == 1)
                require(!view.at("defense").at("crops").empty(), "no opening crop");
            int attacks = 0, shields = 0, alarms = 0;
            bool seen = false, finalSaved = false, inRaid = false;
            timings.clear();
            while (view.at("day") == day && view.at("result").is_null()) {
                require(view.at("pauses").empty(), "unexpected pause " + view.at("pauses").dump());
                require(timings.size() < 4000, "no progress");
                if (day == 100 && !finalSaved && view.at("raid") == false && view.at("time") >= 595.) {
                    checkpoint("final");
                    finalSaved = true;
                }
                if (view.at("raid") == true) {
                    if (!inRaid) {
                        ++alarms;
                        inRaid = true;
                        if (!seen && (day == 1 || day % 10 == 0 || day == 51))
                            checkpoint("raid" + std::to_string(day), true);
                    }
                    seen = true;
                    if (view.at("defense").at("enabled").at(0) == true) {
                        const auto &c = view.at("placed").at("structures").back();
                        if (send({{"action", "shield"}, {"x", c.at("x")}, {"z", c.at("z")}}, true))
                            ++shields;
                    }
                    auto &d = view.at("defense");
                    if (d.at("enabled").at(3) == true) {
                        const auto &c = view.at("placed").at("structures").back();
                        const double x = c.at("x"), z = c.at("z");
                        double best = 1e9;
                        J id;
                        for (auto &b : d.at("beasts"))
                            if (b.at(4) == true) {
                                const auto dist =
                                    std::hypot(b.at(1).get<double>() - x, b.at(2).get<double>() - z);
                                if (dist < best) {
                                    best = dist;
                                    id = b.at(0);
                                }
                            }
                        if (!id.is_null() && send({{"action", "attack"}, {"targetId", id}}, true))
                            ++attacks;
                    }
                }
                inRaid = view.at("raid");
                send({{"action", "advance"}, {"requestId", ++seq}, {"seconds", .25}, {"micros", 250000}});
            }

            require(view.at("result") != "defeat", "defeat");
            require(view.at("day") == day + 1 && view.at("nights") == day, "night not counted");
            require(std::llround(view.at("elapsed").get<double>() * 1000000) - initial == accepted - prior,
                    "elapsed vs receipts");
            const int movie = view.at("music").at("act");
            require(movie == (day % 10 == 0 ? day / 10 : 0), "wrong chapter");
            if (movie) {
                send({{"action", "cinematicStart"}, {"act", movie}});
                send({{"action", "cinematicFinish"}, {"act", movie}});
            }
            ++completed;
            const auto elapsed = std::chrono::duration<double>(Clock::now() - begin).count();
            auto &v = timings;
            require(!v.empty(), "missing advances");
            std::sort(v.begin(), v.end());
            J row = {{"night", completed},
                     {"day", view.at("day")},
                     {"money", view.at("money")},
                     {"outcome", view.at("result")},
                     {"attacks", attacks},
                     {"shields", shields},
                     {"alarms", alarms},
                     {"movie", movie},
                     {"micros", accepted - prior},
                     {"orders", issued - count},
                     {"samples", v.size()},
                     {"p50", v[v.size() / 2]},
                     {"p95", v[(95 * v.size() - 1) / 100]},
                     {"max", v.back()},
                     {"wall", elapsed}};
            if (completed == 100) {
                require(view.at("result") == "victory", "missing victory");
                send({{"action", "continuePostgame"}});
                require(view.at("hiring") == true, "postgame");
                checkpoint("postgame", true);
            } else {
                require(view.at("result").is_null(), "unexpected end");
                checkpoint("night" + std::to_string(day), day % 5 == 0);
            }
            std::cout << "NIGHT " << row.dump() << std::endl;
            if (completed == 100 || elapsed >= budget)
                break;
        }
        std::cout << "END nights=" << completed << std::endl;
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << std::endl;
        if (view.is_object())
            for (const auto key :
                 {"day", "time", "money", "pauses", "hiring", "raid", "result", "note", "advanceAck"})
                if (view.contains(key))
                    std::cerr << key << "=" << view.at(key) << std::endl;
        return 1;
    }
};

int main(int argc, char **argv) {
    int status = VirtualPlayer{}.run(argc, argv);
    std::cout << "PLAYER_CLOSED status=" << status << std::endl;
    return status;
}
