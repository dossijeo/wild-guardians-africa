#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "campaign-session.h"
#include "profile.h"
#include <atomic>
#include <chrono>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <iterator>
#include <random>
#include <set>
#include <stdexcept>
#include <thread>
using Json = nlohmann::json;
// Delay only polling the next response after the dawn assertions. The child
// receives the real command and supplies the full unmodified reply.
struct PollGate {
    std::atomic<bool> arm{false}, release{false};
    std::atomic<uint64_t> held{0};
};
struct CheckedPipe {
    PollGate &gate;
    LivePipe pipe;
    explicit CheckedPipe(PollGate &g) : gate(g) { pipe.open(); }
    void send(std::string text) {
        const bool hold = gate.arm.load();
        const auto id = hold ? Json::parse(text).at("requestId").get<uint64_t>() : 0;
        pipe.send(std::move(text));
        if (hold)
            gate.held = id;
    }
    bool poll(std::string &out) {
        if (gate.held && !gate.release)
            return false;
        return pipe.poll(out);
    }
    void close() { pipe.close(); }
};
using Thread = SessionThread<CheckedPipe>;
static void check(bool ok, const char *message) {
    if (!ok)
        throw std::runtime_error(message);
}
int main() {
    SDL_SetMainReady();
    if (!SDL_Init(0)) {
        std::cerr << SDL_GetError() << '\n';
        return 1;
    }
    try {
        const std::string source{std::istreambuf_iterator<char>(std::cin), {}};
        auto checkpoint = Json::parse(source);
        check(checkpoint.at("day") == 2 && checkpoint.at("time").get<double>() > 570 &&
                  checkpoint.at("time").get<double>() < 600 && checkpoint.at("raid").is_null() &&
                  checkpoint.at("pauses").empty(),
              "fixture is not the expected real pre-dawn state");
        auto path = std::filesystem::temp_directory_path() /
                    ("hiring-clock-" + std::to_string(std::random_device{}()));
        check(std::filesystem::create_directory(path), "create temporary profile");
        Profile profile{path};
        const auto game = profile.saveCopy(source);
        ResponseEffects events;
        VisualPublication views;
        PollGate gate;
        auto engine = std::make_unique<Thread>([&] { return std::make_unique<CheckedPipe>(gate); }, views,
                                               events, 1, 1, true, std::nullopt,
                                               Json{{"action", "start"}, {"snapshot", game.snapshot}});
        std::set<std::string> ids;
        bool hiringEdge = false, hired = false, failed = false;
        size_t advances = 0;
        double confirmed = 0;
        auto pump = [&] {
            while (auto b = events.take(1)) {
                if (b->action == "advance")
                    check(ids.insert(b->requestId).second, "duplicate advance request ID");
                for (const auto &e : b->events) {
                    const auto type = e.value("type", "");
                    if (type == "advanceUnconfirmed" || type == "error") {
                        std::cerr << e.dump().substr(0, 320) << std::endl;
                        failed = true;
                    }
                    if (type == "advanceAck") {
                        ++advances;
                        confirmed += e.at("value").at("inputSecondsConsumed").get<double>();
                    }
                    if (type == "transition" && e.value("field", "") == "hiring" && e.at("value") == true)
                        hiringEdge = true;
                    if (type == "commandResult" && e.value("action", "") == "hire") {
                        check(!e.contains("error") && e.value("note", "").empty(), "hire rejected");
                        hired = true;
                    }
                }
                check(events.ack(1, b->sequence), "effects ack failed");
            }
            check(!failed, "unconfirmed advance or engine error");
            auto s = engine->status();
            check(s.phase != Thread::Phase::Error, "session failed");
        };
        auto until = [&](auto pred, const char *name, int timeoutMs = 30000) {
            auto end = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeoutMs);
            while (true) {
                pump();
                if (pred())
                    return;
                if (std::chrono::steady_clock::now() >= end) {
                    std::cerr << "advances=" << advances << " confirmed=" << confirmed
                              << " blocked=" << engine->status().clock.boundaryBlocked
                              << " hiringEdge=" << hiringEdge << std::endl;
                    throw std::runtime_error(name);
                }
                std::this_thread::sleep_for(std::chrono::milliseconds(2));
            }
        };
        auto view = [&] {
            auto p = views.read(1);
            check(p && p->latest, "missing view");
            return Json::parse(p->latest->payload);
        };
        until([&] { return engine->status().phase == Thread::Phase::Running && views.read(1); },
              "startup timeout");
        check(engine->speed(5) && engine->pause(false), "cannot start session clock");
        until(
            [&] {
                auto v = view();
                return hiringEdge && v.at("hiring") == true && engine->status().clock.boundaryBlocked;
            },
            "no confirmed hiring boundary");
        auto pausedView = view();
        check(hiringEdge && pausedView.at("pauses").is_array() && !pausedView.at("pauses").empty(),
              "hiring pause not witnessed");
        double debt = engine->status().clock.backlog;
        check(debt > 0 && std::isfinite(debt), "invalid pending budget");
        const auto count = advances;
        check(engine->command(1, {{"action", "hire"}, {"crew", Json::array({1, 0, 0, 0})}}),
              "hire not queued");
        until([&] { return hired && view().at("hiring") == false; }, "hire not confirmed");
        auto afterHire = view();
        check(afterHire.at("pauses").empty(), "authority still paused after hire");
        const auto hireSequence = views.read(1)->latest->sequence;
        until(
            [&] {
                auto p = views.read(1);
                return advances > count && p && p->latest && p->latest->sequence > hireSequence &&
                       !engine->status().clock.boundaryBlocked;
            },
            "clock did not resume after hire");
        gate.arm = true;
        until([&] { return gate.held.load() != 0; }, "no sent request to drain");
        engine->requestDrainStop();
        check(!engine->pause(true) && !engine->joinIfFinished(),
              "retirement accepted control or lost in-flight request");
        gate.release = true;
        until([&] { return engine->joinIfFinished(); }, "session close timeout");
        pump();
        check(engine->status().phase == Thread::Phase::Closed &&
                  ids.count(std::to_string(gate.held.load())) == 1,
              "held advance was not confirmed on close");
        check(confirmed > 0 && ids.size() == advances, "unconfirmed or repeated input");
        std::cout << "PASS advances=" << advances << " confirmed=" << confirmed << " debt_at_hiring=" << debt
                  << '\n';
        std::filesystem::remove_all(path);
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
