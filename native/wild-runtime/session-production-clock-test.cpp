#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#if !defined(WILD_SESSION_THREAD_CLOCK) || defined(WILD_VALIDATE_THREAD_CLOCK) ||                            \
    defined(WILD_VALIDATION_PROFILE_ONLY)
#error This integration test must use only the production clock option.
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include <cmath>
#include <filesystem>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
static void run(const std::filesystem::path &root, const std::string &snapshot, bool timed) {
    Profile profile{root};
    Campaign game = profile.saveCopy(snapshot);
    const auto originalId = game.id;
    const auto originalSnapshot = profile.load(originalId).snapshot;
    WorldFrame frame = generateWorld(game);
    populateWorld(frame, game);
    WorldControls controls;
    controls.open(frame, game, Preferences{});
    controls.resize(1280, 720);
    auto &h = controls.live;
    LiveWorld world;
    world.open(game, frame, profile, false, 0, h);
    check(h.available, "fixture unavailable");
    auto pump = [&](float dt = 0.f) {
        world.advance(game, frame, controls, false, dt);
        check(!world.sessionStopped(), "session stopped");
    };
    auto until = [&](auto condition, const char *why) {
        const auto end = SDL_GetTicks() + 30000;
        while (!condition()) {
            pump();
            check(SDL_GetTicks() < end, why);
            SDL_Delay(2);
        }
    };
    auto command = [&](const char *name, auto done) {
        check(controls.action.empty(), "pending UI action");
        controls.action = name;
        world.command(controls, game);
        until([&] { return controls.action.empty() && !h.busy && done(); }, name);
    };
    command("play", [&] { return h.active; });
    check(h.paused == timed, "initial mode or pause mismatch");
    const auto day = game.day;
    const auto initial = game.time;
    const auto held = SDL_GetTicks() + 500;
    while (SDL_GetTicks() < held) {
        pump();
        check(game.day == day && std::abs(game.time - initial) < 1e-6, "advanced without time input");
        SDL_Delay(2);
    }
    if (!timed) {
        // The legacy path requires presentation dt, while the timed path does not.
        const auto deadline = SDL_GetTicks() + 15000;
        while (game.time <= initial + 1e-5) {
            pump(.04f);
            check(SDL_GetTicks() < deadline, "legacy advance missing");
            SDL_Delay(2);
        }
    } else {
        command("pause", [&] { return !h.paused; });
        until([&] { return game.day != day || game.time > initial + 1e-5; }, "timed advance missing");
        check(game.day == day, "unexpected day boundary");
        // No presentation calls: the owner keeps receiving and validating its
        // own acknowledgements. Compare publications, not wall-clock seconds.
        const double beforeGap = game.time;
        SDL_Delay(1200);
        pump(); // Require progress on the very first read, without any further polling.
        check(game.time > beforeGap + 1e-5, "no confirmed progress on first read after gap");
        check(game.day == day, "day changed during presentation gap");
        std::cout << "PASS presentation gap from=" << beforeGap << " to=" << game.time << "\n";
        command("pause", [&] { return h.paused; });
        double stable = game.time;
        auto since = SDL_GetTicks();
        const auto deadline = since + 30000;
        while (SDL_GetTicks() - since < 700) {
            pump();
            check(game.day == day, "day changed on pause");
            if (std::abs(game.time - stable) > 1e-6) {
                stable = game.time;
                since = SDL_GetTicks();
            }
            check(SDL_GetTicks() < deadline, "pause not settled");
            SDL_Delay(2);
        }
        bool damaged = false;
        const auto previous = profile.list(damaged);
        check(!damaged, "prior slot damaged");
        command("save", [&] { return h.saveConfirmation; });
        const auto saved = profile.list(damaged);
        check(!damaged && saved.size() == previous.size() + 1, "save count");
        std::string id;
        for (const auto &candidate : saved) {
            bool old = false;
            for (const auto &p : previous)
                old |= p.id == candidate.id;
            if (!old) {
                check(id.empty(), "multiple saves");
                id = candidate.id;
            }
        }
        check(!id.empty() && id != originalId, "saved identity");
        Campaign restored = profile.load(id);
        check(restored.id == id && restored.day == day && std::abs(restored.time - stable) < 1e-6 &&
                  restored.money == game.money && restored.workers == game.workers,
              "restored state mismatch");
        const auto initialJson = nlohmann::json::parse(originalSnapshot);
        const auto savedJson = nlohmann::json::parse(restored.snapshot);
        check(savedJson.at("slotId") == id && initialJson.at("slotId") == originalId,
              "snapshot identity mismatch");
        check(std::abs(savedJson.at("elapsed").get<double>() - initialJson.at("elapsed").get<double>() -
                       (stable - initial)) < 1e-6,
              "saved elapsed differs from confirmed day clock");
        const auto savedSnapshot = restored.snapshot;
        check(profile.load(originalId).snapshot == originalSnapshot, "original modified");
        world.close();
        const auto retire = SDL_GetTicks() + 15000;
        while (!world.collectRetired()) {
            check(SDL_GetTicks() < retire, "retire timeout");
            SDL_Delay(2);
        }
        world.shutdown();
        WorldFrame frame2 = generateWorld(restored);
        populateWorld(frame2, restored);
        WorldControls c2;
        c2.open(frame2, restored, Preferences{});
        c2.resize(1280, 720);
        LiveWorld reopened;
        reopened.open(restored, frame2, profile, false, 0, c2.live);
        check(c2.live.available, "saved copy unavailable");
        c2.action = "play";
        reopened.command(c2, restored);
        const auto deadline2 = SDL_GetTicks() + 30000;
        while (!c2.live.active) {
            reopened.advance(restored, frame2, c2, false, 0);
            check(!reopened.sessionStopped() && SDL_GetTicks() < deadline2, "reopen failed");
            SDL_Delay(2);
        }
        check(c2.live.paused && restored.day == day && std::abs(restored.time - stable) < 1e-6,
              "reopen not paused at saved time");
        c2.action = "pause";
        reopened.command(c2, restored);
        check(!c2.live.paused, "reopen resume rejected");
        while (restored.time <= stable + 1e-5) {
            reopened.advance(restored, frame2, c2, false, 0);
            check(!reopened.sessionStopped() && SDL_GetTicks() < deadline2, "reopened advance missing");
            SDL_Delay(2);
        }
        const auto afterResume = profile.list(damaged);
        check(!damaged && afterResume.size() == saved.size(), "save order duplicated after resume");
        check(profile.load(id).snapshot == savedSnapshot && profile.load(originalId).snapshot == originalSnapshot,
              "saved or original slot modified after resume");
        reopened.close();
        // Close while the first session is running. The public API does not
        // reveal whether an advance request is in flight at this instant.
        const auto retire2 = SDL_GetTicks() + 15000;
        while (!reopened.collectRetired()) {
            check(SDL_GetTicks() < retire2, "reopen retire timeout");
            SDL_Delay(2);
        }
        // Reuse the same LiveWorld after retirement, with the original slot as
        // a distinct session at the earlier clock. No synthetic game state.
        Campaign other = profile.load(originalId);
        const auto expected = other;
        check(other.id != id && other.time + 1e-5 < restored.time, "sessions not distinguishable");
        WorldFrame frame3 = generateWorld(other);
        populateWorld(frame3, other);
        WorldControls c3;
        c3.open(frame3, other, Preferences{});
        c3.resize(1280, 720);
        reopened.open(other, frame3, profile, false, 0, c3.live);
        check(c3.live.available && !c3.live.active && !c3.live.saveConfirmation, "new session initial HUD");
        c3.action = "play";
        reopened.command(c3, other);
        const auto deadline3 = SDL_GetTicks() + 30000;
        while (!c3.live.active) {
            reopened.advance(other, frame3, c3, false, 0);
            check(!reopened.sessionStopped() && SDL_GetTicks() < deadline3, "new session failed to open");
            SDL_Delay(2);
        }
        const auto checkOther = [&] {
            check(c3.live.paused && other.id == originalId && other.day == expected.day &&
                      std::abs(other.time - expected.time) < 1e-6 && other.money == expected.money &&
                      other.workers == expected.workers && !c3.live.saveConfirmation && !c3.live.hiring &&
                      c3.live.message.empty() && reopened.worldEffects().empty(),
                  "old session leaked into paused new session");
        };
        checkOther();
        const auto quietUntil = SDL_GetTicks() + 1000;
        while (SDL_GetTicks() < quietUntil) {
            reopened.advance(other, frame3, c3, false, 0);
            check(!reopened.sessionStopped(), "new session stopped during quiet check");
            checkOther();
            SDL_Delay(2);
        }
        const auto newSlots = profile.list(damaged);
        check(!damaged && newSlots.size() == saved.size(), "old session created extra slot");
        check(profile.load(id).snapshot == savedSnapshot && profile.load(originalId).snapshot == originalSnapshot,
              "old session changed slots after replacement");
        reopened.close();
        const auto retire3 = SDL_GetTicks() + 15000;
        while (!reopened.collectRetired()) {
            check(SDL_GetTicks() < retire3, "new session retire timeout");
            SDL_Delay(2);
        }
        reopened.shutdown();
        std::cout << "PASS replacement original=" << other.id << " paused=" << other.time << " prior="
                  << restored.time << " slots=" << newSlots.size() << "\n";
        std::cout << "PASS timed initial=" << initial << " saved=" << stable << " resumed=" << restored.time
                  << "\n";
        return;
    }
    world.close();
    const auto retire = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < retire, "retire timeout");
        SDL_Delay(2);
    }
    world.shutdown();
    std::cout << "PASS default initial=" << initial << " advanced=" << game.time << "\n";
}
int main(int argc, char **argv) {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_AUDIO)) {
        std::cerr << SDL_GetError() << '\n';
        return 1;
    }
    try {
        check(SDL_getenv("WG_BETA_TMP") && *SDL_getenv("WG_BETA_TMP"), "launcher scratch required");
        check(argc == 2 && (std::string(argv[1]) == "--default" || std::string(argv[1]) == "--timed"),
              "test mode");
        const bool timed = std::string(argv[1]) == "--timed";
        const char *request = std::getenv("WG_SESSION_THREAD_CLOCK");
        check(timed ? request && std::string(request) == "1" : !request,
              "unexpected session clock environment");
        const std::string snapshot{std::istreambuf_iterator<char>(std::cin), {}};
        check(!snapshot.empty(), "missing fixture");
        const auto root = std::filesystem::u8path(SDL_getenv("WG_BETA_TMP"));
        auto path = root / (timed ? "production-clock-optin" : "production-clock-default");
        check(std::filesystem::create_directory(path), "profile must be new");
        run(path, snapshot, timed);
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
    SDL_Quit();
    return 0;
}
