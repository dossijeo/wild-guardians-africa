#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-pipe.h"
#include "session-owner.h"
#include <json.hpp>
#include <chrono>
#include <cmath>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
using J = nlohmann::json;
using Owner = SessionOwner<LivePipe>;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
struct Outcome {
    J effects = J::array(), view, save;
    double confirmed = 0, backlog = 0;
    int acks = 0, reads = 0;
};
static Outcome run(const std::string &snapshot, int readEvery) {
    LivePipe pipe;
    pipe.open();
    VisualPublication visual;
    ResponseEffects effects;
    Owner owner(pipe, visual, effects, 1);
    Outcome out;
    auto drain = [&] {
        while (auto b = effects.take(1)) {
            for (const auto &e : b->events) {
                const auto type = e.value("type", "");
                check(type != "error" && type != "advanceUnconfirmed",
                      "authority returned an error or unknown advance");
                if (type == "advanceAck") {
                    out.confirmed += e.at("value").at("inputSecondsConsumed").get<double>();
                    ++out.acks;
                }
                if (type == "save")
                    out.save = J::parse(e.at("value").get<std::string>());
                else
                    out.effects.push_back(e);
            }
            check(effects.ack(1, b->sequence), "effect receipt failed");
        }
    };
    auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(60);
    auto checkTime = [&] { check(std::chrono::steady_clock::now() < deadline, "host timeout"); };
    const J start = {{"action", "start"}, {"snapshot", snapshot}};
    while (!owner.startCampaign(start)) {
        drain();
        checkTime();
        SDL_Delay(1);
    }
    drain();
    for (int i = 0; i < 30; ++i) {
        owner.step(.1); // Identical session input; host polling contributes zero time.
        while (owner.pending() && owner.state() == Owner::State::Running) {
            drain();
            checkTime();
            SDL_Delay(1);
            owner.step(0);
        }
        drain();
        check(owner.state() == Owner::State::Running && !owner.boundaryBlocked(), "advance did not complete");
        if (readEvery && (i + 1) % readEvery == 0) {
            auto p = visual.read(1);
            check(p && p->latest, "missing intermediate view");
            ++out.reads;
        }
    }
    check(owner.save(), "save not admitted");
    owner.step(0);
    while (owner.pending() && owner.state() == Owner::State::Running) {
        drain();
        checkTime();
        SDL_Delay(1);
        owner.step(0);
    }
    drain();
    check(owner.state() == Owner::State::Running && out.save.is_object(), "save did not complete");
    out.backlog = owner.backlog();
    auto p = visual.read(1);
    check(p && p->latest, "missing final view");
    out.view = J::parse(p->latest->payload);
    owner.close();
    drain();
    while (owner.state() == Owner::State::Closing) {
        owner.flush();
        drain();
        checkTime();
    }
    check(owner.state() == Owner::State::Closed && !owner.faulted(), "session did not close cleanly");
    return out;
}
int main() {
    SDL_SetMainReady();
    if (!SDL_Init(0)) {
        std::cerr << SDL_GetError() << '\n';
        return 1;
    }
    try {
        const std::string snapshot{std::istreambuf_iterator<char>(std::cin), {}};
        auto source = J::parse(snapshot);
        check(source.at("pauses").empty() && source.at("raid").is_null() &&
                  source.at("workers").size() >= 2 && !source.at("plants").empty(),
              "fixture unsuitable");
        const auto normal = run(snapshot, 1);
        check(normal.reads == 30 && normal.acks == 30 && normal.confirmed > 0 &&
                  std::abs(normal.confirmed + normal.backlog - 3.) < 1e-10,
              "normal schedule failed");
        check(normal.save.at("elapsed").get<double>() > source.at("elapsed").get<double>(),
              "game did not advance");
        for (const int interval : {10, 0}) {
            const auto other = run(snapshot, interval);
            check(other.reads == (interval ? 3 : 0), "incorrect presentation schedule");
            check(other.acks == normal.acks && std::abs(normal.confirmed - other.confirmed) < 1e-12 &&
                      std::abs(normal.backlog - other.backlog) < 1e-12 &&
                      std::abs(other.confirmed + other.backlog - 3.) < 1e-10,
                  "confirmed clock differs");
            check(normal.effects == other.effects && normal.view == other.view, "events or game view differ");
            auto a = normal.save, b = other.save;
            for (const char *k : {"savedAt", "slotId"}) {
                a.erase(k);
                b.erase(k);
            }
            check(a == b, "saved game differs");
        }
        std::cout << "PASS acks=" << normal.acks << " confirmed=" << normal.confirmed
                  << " backlog=" << normal.backlog << " reads=30/3/0\n";
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
