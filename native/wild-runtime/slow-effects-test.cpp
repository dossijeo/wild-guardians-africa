#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "campaign-session.h"
#include "session-delivery.h"
#include "session-results.h"
#include <chrono>
#include <iostream>
#include <iterator>
#include <set>
#include <stdexcept>
#include <thread>
using J = nlohmann::json;
using Thread = SessionThread<LivePipe>;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
struct Silent {
    void cue(const std::string &) {}
    void field(const std::string &, const std::string &, const std::string &, const std::string &, float) {}
    void close() {}
};
struct InstrumentedResults {
    SessionResults real;
    std::set<std::uint64_t> sequences;
    std::set<std::string> advanceIds;
    size_t batches = 0, advances = 0, closes = 0;
    double confirmed = 0;
    bool invalid = false;
    InstrumentedResults()
        : real(
              1, [](const std::string &) { return SessionResults::SaveResult::written; },
              [](const SessionResults::Notice &) { return true; }) {}
    bool apply(const ResponseEffects::Batch &b) {
        if (!real.apply(b))
            return false;
        if (!sequences.insert(b.sequence).second)
            invalid = true;
        ++batches;
        for (const auto &e : b.events) {
            auto type = e.value("type", "");
            if (type == "error" || type == "advanceUnconfirmed")
                invalid = true;
            if (type == "sessionClosed") {
                ++closes;
                if (e.value("value", "") != "normal")
                    invalid = true;
            }
            if (type == "advanceAck") {
                if (!advanceIds.insert(b.requestId).second)
                    invalid = true;
                ++advances;
                confirmed += e.at("value").at("inputSecondsConsumed").get<double>();
            }
        }
        return true;
    }
};
static void run(const std::string &snapshot, int fps, int speed) {
    VisualPublication views;
    ResponseEffects events;
    TutorialPresentation reading;
    TutorialFlow flow;
    ThreadTutorialController tutorial(1, "en", reading, flow);
    AudioEffectsConsumer audio(1);
    SessionDelivery delivery(1, tutorial, audio);
    InstrumentedResults results;
    Silent sound;
    auto thread = openCampaignSession(views, events, 1, {{"action", "start"}, {"snapshot", snapshot}});
    auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(60);
    auto pump = [&] {
        auto s =
            delivery.pumpFrame(events, 0, 0, sound, [](auto, auto, const auto &) { return true; }, results);
        check(s != SessionDelivery::Status::error && s != SessionDelivery::Status::retry, "delivery failed");
        delivery.takeOutcome();
        return s;
    };
    while (thread->status().phase == Thread::Phase::Starting) {
        pump();
        check(std::chrono::steady_clock::now() < deadline, "startup timeout");
        SDL_Delay(1);
    }
    check(thread->status().phase == Thread::Phase::Running, "startup failed");
    pump();
    auto first = views.read(1);
    check(first && first->latest, "missing initial view");
    const double initial = J::parse(first->latest->payload).at("elapsed").get<double>();
    check(thread->speed(speed), "speed not admitted");
    check(thread->pause(false), "unpause not admitted");
    size_t maxPending = 0, frames = 0, retainedSamples = 0;
    double maxBacklog = 0;
    auto begin = std::chrono::steady_clock::now();
    auto end = begin + std::chrono::seconds(6);
    auto next = begin;
    auto period = std::chrono::microseconds(1000000 / fps);
    while (std::chrono::steady_clock::now() < end) {
        next += period;
        auto st = thread->status();
        check(st.phase == Thread::Phase::Running && !st.clock.unknown, "session failed");
        maxPending = std::max(maxPending, events.pending());
        maxBacklog = std::max(maxBacklog, st.clock.backlog);
        retainedSamples += st.clock.replyRetained ? 1 : 0;
        const auto before = results.batches;
        pump();
        check(results.batches - before <= SessionDelivery::frameLimit, "frame budget exceeded");
        if (++frames % 5 == 0) {
            auto v = views.read(1);
            check(bool(v), "visual read failed");
        }
        std::this_thread::sleep_until(next);
    }
    const auto atStop = results.advances;
    const auto pendingAtStop = events.pending();
    thread->requestDrainStop(); // Never repeats the in-flight request.
    bool terminal = false;
    while (!thread->joinIfFinished() || events.pending()) {
        auto s = pump();
        terminal |= s == SessionDelivery::Status::terminal;
        check(std::chrono::steady_clock::now() < deadline, "drain timeout");
        SDL_Delay(1);
    }
    auto status = thread->status();
    check(status.phase == Thread::Phase::Closed && terminal && results.closes == 1 && !results.invalid,
          "close lost, duplicated, or failed effects");
    auto last = views.read(1);
    check(last && last->latest, "missing final view");
    const double elapsed = J::parse(last->latest->payload).at("elapsed").get<double>() - initial;
    check(results.advances > 0 && results.confirmed > 0 && elapsed > 0, "no confirmed progress");
    std::cout << "fps=" << fps << " speed=" << speed << " frames=" << frames << " consumed_before_drain=" << atStop
              << " advances_total=" << results.advances << " batches=" << results.batches
              << " pending_at_stop=" << pendingAtStop << " max_pending=" << maxPending
              << " retained_samples=" << retainedSamples << " max_backlog=" << maxBacklog
              << " confirmed=" << results.confirmed << " elapsed=" << elapsed << '\n';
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
        for (const int speed : {1, 5}) {
            run(snapshot, 10, speed);
            run(snapshot, 15, speed);
        }
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
