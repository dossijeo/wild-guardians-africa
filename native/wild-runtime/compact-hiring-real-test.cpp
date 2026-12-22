#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-pipe.h"
#include "session-owner.h"
#include <json.hpp>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
using J = nlohmann::json;
using Owner = SessionOwner<LivePipe>;
static void check(bool ok, const char *why) {
    if (!ok)
        throw std::runtime_error(why);
}
struct Outcome {
    J events = J::array(), view, save;
    std::string saveNote;
    Owner::InputTotals totals;
    double backlog = 0;
    std::size_t maximumPending = 0;
    int groups = 0;
    bool hiring = false, saveSeen = false;
};
static Outcome run(const std::string &snapshot, bool compact) {
    LivePipe pipe;
    pipe.open();
    VisualPublication visual;
    ResponseEffects effects(64, 4u * 1024u * 1024u, compact);
    Owner owner(pipe, visual, effects, 1);
    Outcome out;
    auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(90);
    auto checkTime = [&] { check(std::chrono::steady_clock::now() < deadline, "real host timeout"); };
    auto drain = [&] {
        while (auto b = effects.take(1)) {
            J kept = J::array();
            for (const auto &event : b->events) {
                const auto type = event.at("type").get<std::string>();
                check(type != "advanceUnconfirmed" && type != "error",
                      "host returned error or unknown advance");
                if (type == "advanceAck")
                    continue;
                if (type == "transition" && event.value("field", std::string{}) == "hiring" &&
                    event.at("value") == true)
                    out.hiring = true;
                if (type == "commandResult" && b->action == "save")
                    out.saveNote = event.value("note", std::string{});
                if (type == "save") {
                    check(!out.saveSeen, "save delivered twice");
                    out.save = J::parse(event.at("value").get_ref<const std::string &>());
                    out.saveSeen = true;
                    // The save's two random fields are compared separately below.
                    kept.push_back({{"type", "save"}});
                } else
                    kept.push_back(event);
            }
            if (!kept.empty())
                out.events.push_back({{"sequence", b->sequence},
                                      {"requestId", b->requestId},
                                      {"action", b->action},
                                      {"events", std::move(kept)}});
            check(effects.ack(1, b->sequence), "effects acknowledgement failed");
        }
    };
    const J start = {{"action", "start"}, {"snapshot", snapshot}};
    while (!owner.startCampaign(start)) {
        checkTime();
        SDL_Delay(1);
    }
    drain();
    check(owner.state() == Owner::State::Running, "startup failed");
    // Group size stays below the unchanged 64-slot capacity in ordinary mode.
    // During the group neither the effects queue nor visual publication is read.
    constexpr int groupSize = 48, maxAdvances = 1000;
    while (!owner.boundaryBlocked() && owner.inputTotals().count < maxAdvances) {
        for (int i = 0; i < groupSize && !owner.boundaryBlocked() && owner.inputTotals().count < maxAdvances;
             ++i) {
            const auto before = owner.inputTotals().count;
            owner.step(.15);
            while (owner.pending() && owner.state() == Owner::State::Running) {
                check(!owner.hasLocalReply(), "backpressure during undrained group");
                checkTime();
                SDL_Delay(1);
                owner.step(0);
            }
            check(owner.state() == Owner::State::Running, "owner failed during group");
            check(owner.inputTotals().count == before + 1, "advance was not committed exactly once");
        }
        ++out.groups;
        out.maximumPending = std::max(out.maximumPending, effects.pending());
        drain();
    }
    check(owner.boundaryBlocked() && out.hiring, "no confirmed hiring boundary");
    out.totals = owner.inputTotals();
    out.backlog = owner.backlog();
    const auto pair = visual.read(1);
    check(pair && pair->latest, "missing view at hiring boundary");
    out.view = J::parse(pair->latest->payload);
    check(out.view.at("hiring") == true && out.view.at("pauses").is_array() &&
              std::find(out.view.at("pauses").begin(), out.view.at("pauses").end(), J("hiring")) !=
                  out.view.at("pauses").end(),
          "hiring view missing");
    // Save at the real authority boundary; report a real rejection as such.
    owner.paused(true);
    check(owner.save(), "save was not admitted");
    owner.step(0);
    while (owner.pending() && owner.state() == Owner::State::Running) {
        check(!owner.hasLocalReply(), "backpressure while saving");
        checkTime();
        SDL_Delay(1);
        owner.step(0);
    }
    check(owner.state() == Owner::State::Running, "save failed with unknown outcome");
    drain();
    check(out.saveSeen || !out.saveNote.empty(), "save had neither copy nor rejection");
    owner.close();
    drain();
    while (owner.state() == Owner::State::Closing) {
        owner.flush();
        drain();
        checkTime();
    }
    check(owner.state() == Owner::State::Closed && !owner.faulted(), "close failed");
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
        const auto initial = J::parse(snapshot);
        check(initial.at("day") == 2 && initial.at("time").get<double>() > 570 &&
                  initial.at("time").get<double>() < 600 && initial.at("raid").is_null() &&
                  initial.at("pauses").empty(),
              "fixture is not confirmed pre-dawn Sabana");
        const auto ordinary = run(snapshot, false), compact = run(snapshot, true);
        check(ordinary.hiring && compact.hiring && ordinary.events == compact.events,
              "mandatory effects or identities differ");
        check(ordinary.view == compact.view, "confirmed views differ");
        check(ordinary.totals.count == compact.totals.count &&
                  ordinary.totals.lastRequestId == compact.totals.lastRequestId &&
                  ordinary.totals.lastConsumed == compact.totals.lastConsumed &&
                  ordinary.totals.consumed == compact.totals.consumed && ordinary.backlog == compact.backlog,
              "clock accounting differs");
        check(ordinary.saveSeen == compact.saveSeen && ordinary.saveNote == compact.saveNote,
              "save result differs");
        if (ordinary.saveSeen) {
            auto a = ordinary.save, b = compact.save;
            for (const char *key : {"savedAt", "slotId"}) {
                a.erase(key);
                b.erase(key);
            }
            check(a == b, "saved state differs");
        }
        std::cout << "PASS groups=" << ordinary.groups << " advances=" << ordinary.totals.count
                  << " confirmed=" << ordinary.totals.consumed << " last=" << ordinary.totals.lastRequestId
                  << " backlog=" << ordinary.backlog << " max_pending=" << ordinary.maximumPending << "/"
                  << compact.maximumPending << " hiring=1 save=" << (ordinary.saveSeen ? "copy" : "rejected")
                  << " note=" << ordinary.saveNote << '\n';
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
