#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "campaign-session.h"
#include "session-delivery.h"
#include "session-results.h"
#include <chrono>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <iterator>
#include <set>
#include <stdexcept>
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
struct Results {
    SessionResults real;
    std::set<std::string> ids;
    uint64_t lastSequence = 0;
    size_t batches = 0, pureAck = 0, mixedAck = 0, other = 0, closes = 0;
    double confirmed = 0;
    bool invalid = false;
    Results()
        : real(
              1, [](const std::string &) { return SessionResults::SaveResult::written; },
              [](const SessionResults::Notice &) { return true; }) {}
    bool apply(const ResponseEffects::Batch &b) {
        if (!real.apply(b))
            return false;
        if (b.sequence <= lastSequence)
            invalid = true;
        lastSequence = b.sequence;
        ++batches;
        bool ack = false;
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
                if (ack || b.action != "advance" || !ids.insert(b.requestId).second)
                    invalid = true;
                ack = true;
                confirmed += e.at("value").at("inputSecondsConsumed").get<double>();
            }
        }
        if (ack && b.events.size() == 1)
            ++pureAck;
        else if (ack)
            ++mixedAck;
        else
            ++other;
        return true;
    }
};
static void run(const std::string &snapshot, bool compact) {
    auto source = J::parse(snapshot);
    check(source.at("pauses").empty() && source.at("raid").is_null() && source.at("workers").size() >= 2 &&
              !source.at("plants").empty(),
          "fixture unsuitable");
    VisualPublication views;
    ResponseEffects events(64, 4u * 1024u * 1024u, compact);
    TutorialPresentation reading;
    TutorialFlow flow;
    ThreadTutorialController tutorial(1, "en", reading, flow);
    AudioEffectsConsumer audio(1);
    SessionDelivery delivery(1, tutorial, audio);
    Results results;
    Silent sound;
    auto thread = openCampaignSession(views, events, 1, {{"action", "start"}, {"snapshot", snapshot}});
    auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(40);
    auto pump = [&] {
        auto s =
            delivery.pumpFrame(events, 0, 0, sound, [](auto, auto, const auto &) { return true; }, results);
        check(s != SessionDelivery::Status::error && s != SessionDelivery::Status::retry, "delivery failed");
        delivery.takeOutcome();
        return s;
    };
    auto guard = [&] {
        check(std::chrono::steady_clock::now() < deadline, "timeout");
        auto s = thread->status();
        check(s.phase != Thread::Phase::Error && !s.clock.unknown, "session failed");
    };
    while (thread->status().phase == Thread::Phase::Starting) {
        pump();
        guard();
        SDL_Delay(1);
    }
    check(thread->status().phase == Thread::Phase::Running, "startup failed");
    while (events.pending())
        pump();
    auto first = views.read(1);
    check(first && first->latest, "missing initial view");
    const double initial = J::parse(first->latest->payload).at("elapsed").get<double>();
    check(thread->speed(5) && thread->pause(false), "clock controls not admitted");
    while (true) {
        auto s = thread->status();
        guard();
        if (s.clockAvailable && !s.clock.paused && s.clock.speed == 5)
            break;
        SDL_Delay(1);
    }
    // Presentation suspension: no pump and no visual read in this interval.
    SDL_Delay(1200);
    const auto held = thread->status();
    const auto queued = events.pending();
    check(held.phase == Thread::Phase::Running && !held.clock.unknown,
          "failed during presentation suspension");
    const auto resumeAt = std::chrono::steady_clock::now();
    while (true) {
        pump();
        guard();
        auto s = thread->status();
        // A new advance may already be in flight while running; recovery
        // means the delivered queue and the retained reply have drained.
        if (!events.pending() && !s.clock.replyRetained)
            break;
        SDL_Delay(1);
    }
    const auto recoveryMs =
        std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - resumeAt)
            .count();
    check(thread->pause(true), "pause not admitted");
    while (true) {
        pump();
        guard();
        auto s = thread->status();
        if (s.clockAvailable && s.clock.paused && !s.clock.replyRetained && !s.clock.transportPending &&
            !events.pending())
            break;
        SDL_Delay(1);
    }
    auto stopped = thread->status();
    auto last = views.read(1);
    check(last && last->latest, "missing final view");
    double elapsed = J::parse(last->latest->payload).at("elapsed").get<double>() - initial;
    check(results.pureAck + results.mixedAck > 0 && results.confirmed > 0 && elapsed > 0,
          "no confirmed progress");
    thread->requestDrainStop();
    bool terminal = false;
    while (!thread->joinIfFinished() || events.pending()) {
        terminal |= pump() == SessionDelivery::Status::terminal;
        guard();
        SDL_Delay(1);
    }
    check(thread->status().phase == Thread::Phase::Closed && terminal && results.closes == 1 &&
              !results.invalid,
          "lost, duplicated or uncertain results");
    const auto totals = thread->status().clock.inputs;
    check(totals.count >= results.ids.size() && totals.consumed > 0 &&
              std::abs(totals.consumed - elapsed) < 1e-5,
          "owner clock mismatch");
    if (!compact)
        check(totals.count == results.ids.size() && std::abs(results.confirmed - totals.consumed) < 1e-6,
              "missing individual receipt");
    else
        check(totals.count > results.ids.size(), "no compactable advances observed");
    std::cout << "PASS compact=" << compact << " owner_count=" << totals.count
              << " owner_confirmed=" << totals.consumed << " pending_at_resume=" << queued
              << " producer_reply_retained=" << held.clock.replyRetained
              << " transport_pending=" << held.clock.transportPending << " status_age_ms="
              << std::chrono::duration_cast<std::chrono::milliseconds>(resumeAt - held.sampledAt).count()
              << " backlog_at_resume=" << held.clock.backlog << " recovery_ms=" << recoveryMs
              << " pure_ack=" << results.pureAck << " mixed_ack=" << results.mixedAck
              << " other=" << results.other << " batches=" << results.batches
              << " delivered_consumption=" << results.confirmed << " final_backlog=" << stopped.clock.backlog
              << " elapsed=" << elapsed << '\n';
}
int main() {
    SDL_SetMainReady();
    if (!SDL_Init(0)) {
        std::cerr << SDL_GetError() << '\n';
        return 1;
    }
    try {
        const std::string snapshot{std::istreambuf_iterator<char>(std::cin), {}};
        run(snapshot, false);
        run(snapshot, true);
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
