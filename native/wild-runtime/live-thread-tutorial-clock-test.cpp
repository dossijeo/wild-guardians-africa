#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include <cmath>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <random>
#include <stdexcept>
#include <string>
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
static void exercise(const std::filesystem::path &path, bool en) {
    Profile profile{path};
    Campaign game = profile.prepareStart(0, 0, true)->finish();
    const auto center = nlohmann::json::parse(game.snapshot).at("villages").at(0).at("center");
    WorldFrame frame = generateWorld(game);
    populateWorld(frame, game);
    WorldControls controls;
    Preferences prefs;
    prefs.english = en;
    controls.open(frame, game, prefs);
    controls.resize(1280, 720);
    auto &h = controls.live;
    LiveWorld world;
    world.open(game, frame, profile, en, 0, h);
    check(h.available, "village unavailable");
    auto pump = [&] {
        world.advance(game, frame, controls, false, 0.f);
        check(!world.sessionStopped(), "session stopped");
    };
    auto until = [&](auto condition, const char *name, unsigned timeout = 30000) {
        const auto end = SDL_GetTicks() + timeout;
        while (!condition()) {
            pump();
            if (SDL_GetTicks() >= end) {
                std::cerr << "TIMEOUT phase=" << name << " lang=" << (en ? "en" : "es")
                          << " action=" << controls.action << " busy=" << h.busy << " paused=" << h.paused
                          << " hiring=" << h.hiring
                          << " reading=" << (world.reading.view() ? world.reading.view()->id : "")
                          << " day=" << game.day << " time=" << game.time << " message=" << h.message
                          << std::endl;
                throw std::runtime_error(name);
            }
            SDL_Delay(2);
        }
    };
    auto command = [&](const char *name, auto done) {
        check(controls.action.empty(), "previous action remains");
        controls.action = name;
        world.command(controls, game);
        until([&] { return controls.action.empty() && !h.busy && done(); }, name);
    };
    auto stable = [&](const char *name) {
        const auto day = game.day;
        const auto time = game.time;
        const auto end = SDL_GetTicks() + 1000;
        while (SDL_GetTicks() < end) {
            pump();
            check(day == game.day && std::abs(time - game.time) < 1e-6, name);
            SDL_Delay(2);
        }
    };
    auto dismiss = [&] {
        auto d = world.reading.dismiss(false);
        check(d && world.requestTutorial(*d), "dismiss rejected");
        until([&] { return !world.reading.waiting(); }, "dismiss timeout");
    };
    command("play", [&] { return h.active && world.reading.view().has_value(); });
    check(h.paused && world.reading.view()->id == "basic.introduction" &&
              world.reading.view()->language == (en ? "en" : "es") && world.reading.view()->reading,
          "intro missing");
    stable("time advanced during manual pause");
    const int introDay = game.day;
    const double introTime = game.time;
    // The rules mark this narration nonblocking. Ask the public API to resume.
    command("pause", [&] { return !h.paused; });
    until([&] { return game.day != introDay || game.time > introTime + 1e-5; },
          "no advance during narration");
    check(world.reading.view() && world.reading.view()->id == "basic.introduction" &&
              world.reading.view()->reading,
          "intro disappeared before dismissal");
    const double during = game.time;
    dismiss();
    until([&] { return game.day != introDay || game.time > during + 1e-5; }, "no advance after intro");
    check(world.reading.view() && world.reading.view()->id == "basic.center", "center guidance missing");
    check(game.day == introDay, "unexpected day change");
    command("pause", [&] { return h.paused; });
    // Drain a possible already admitted advance before issuing game commands.
    double sample = game.time;
    auto stableSince = SDL_GetTicks();
    const auto deadline = SDL_GetTicks() + 30000;
    while (SDL_GetTicks() - stableSince < 700) {
        pump();
        if (std::abs(game.time - sample) > 1e-6) {
            sample = game.time;
            stableSince = SDL_GetTicks();
        }
        check(SDL_GetTicks() < deadline, "pause drain");
        SDL_Delay(2);
    }
    command("recommended", [&] { return h.center; });
    controls.crop = 0;
    controls.pointX = center.at("x").get<float>() - 6;
    controls.pointZ = center.at("z").get<float>() - 6;
    command("plant", [&] { return h.hiring; });
    check(world.reading.view() && world.reading.view()->id == "basic.hiring", "hiring reading missing");
    // During the modal the real keyboard handler does not expose P. Record this
    // limitation; the following request tests the lower public command API only.
    check(controls.action.empty(), "action not consumed");
    SDL_Event event{};
    event.type = SDL_EVENT_KEY_DOWN;
    event.key.key = SDLK_P;
    controls.event(event);
    check(controls.action.empty(), "hiring P unexpectedly generated an action");
    std::cout << "UI_RESUME_HIRING unavailable lang=" << (en ? "en" : "es") << std::endl;
    command("pause", [&] { return !h.paused; });
    stable("time advanced during hiring");
    controls.crew = {1, 0, 0, 1};
    command("hire", [&] { return !h.hiring && game.workers == 2; });
    check(world.reading.view() && world.reading.view()->id == "basic.work", "expected work after hire");
    const int hiredDay = game.day;
    const double hiredTime = game.time;
    // Respect each real reading; do not synthesize a tutorial response.
    for (int i = 0; i < 6 && world.reading.view() && world.reading.view()->reading; i++)
        dismiss();
    until([&] { return game.day != hiredDay || game.time > hiredTime + 1e-5; },
          "no advance after final pause");
    check(game.day == hiredDay, "day changed after hire");
    // Pause manually after the successful hire; allow an already admitted
    // advance to publish before capturing the slot.
    command("pause", [&] { return h.paused; });
    double frozenSample = game.time;
    auto stableAt = SDL_GetTicks();
    const auto drainEnd = SDL_GetTicks() + 30000;
    while (SDL_GetTicks() - stableAt < 1000) {
        pump();
        if (std::abs(game.time - frozenSample) > 1e-6) {
            frozenSample = game.time;
            stableAt = SDL_GetTicks();
        }
        check(SDL_GetTicks() < drainEnd, "pause after hire did not settle");
        SDL_Delay(2);
    }
    const int savedDay = game.day, savedMoney = game.money, savedWorkers = game.workers;
    const double savedTime = game.time;
    check(savedWorkers == 2, "unexpected saved workers");
    bool damaged = false;
    auto prior = profile.list(damaged);
    check(!damaged, "prior slot damage");
    command("save", [&] { return h.saveConfirmation; });
    auto slots = profile.list(damaged);
    check(!damaged && slots.size() == prior.size() + 1, "save slot missing or duplicate");
    std::string id;
    for (const auto &candidate : slots) {
        bool existed = false;
        for (const auto &old : prior)
            if (old.id == candidate.id)
                existed = true;
        if (!existed) {
            check(id.empty(), "duplicate save slots");
            id = candidate.id;
        }
    }
    check(!id.empty(), "missing new slot");
    Campaign restored = profile.load(id);
    check(restored.id == id && restored.day == savedDay && restored.workers == savedWorkers &&
              restored.money == savedMoney && std::abs(restored.time - savedTime) < 1e-6,
          "saved slot mismatch");
    world.close();
    const auto closeEnd = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < closeEnd, "first session retirement");
        SDL_Delay(2);
    }
    world.shutdown();

    WorldFrame reopenedFrame = generateWorld(restored);
    populateWorld(reopenedFrame, restored);
    WorldControls reopenedControls;
    reopenedControls.open(reopenedFrame, restored, prefs);
    reopenedControls.resize(1280, 720);
    auto &reopenedHud = reopenedControls.live;
    LiveWorld reopened;
    reopened.open(restored, reopenedFrame, profile, en, 0, reopenedHud);
    auto pumpAgain = [&] {
        reopened.advance(restored, reopenedFrame, reopenedControls, false, 0.f);
        check(!reopened.sessionStopped(), "reopened session stopped");
        check(!reopenedHud.hiring, "hiring reopened");
        if (const auto &view = reopened.reading.view(); view)
            check(view->id != "basic.introduction" && view->id != "basic.hiring",
                  "obsolete tutorial repeated");
    };
    auto waitAgain = [&](auto condition, const char *label, unsigned timeout = 30000) {
        const auto end = SDL_GetTicks() + timeout;
        while (!condition()) {
            pumpAgain();
            if (SDL_GetTicks() >= end) {
                std::cerr << "REOPEN_TIMEOUT " << label << " lang=" << (en ? "en" : "es")
                          << " action=" << reopenedControls.action << " busy=" << reopenedHud.busy
                          << " paused=" << reopenedHud.paused << " hiring=" << reopenedHud.hiring
                          << " reading=" << (reopened.reading.view() ? reopened.reading.view()->id : "")
                          << " time=" << restored.time << std::endl;
                throw std::runtime_error(label);
            }
            SDL_Delay(2);
        }
    };
    auto commandAgain = [&](const char *name, auto condition) {
        check(reopenedControls.action.empty(), "reopened action pending");
        reopenedControls.action = name;
        reopened.command(reopenedControls, restored);
        waitAgain([&] { return reopenedControls.action.empty() && !reopenedHud.busy && condition(); }, name);
    };
    check(reopenedHud.available, "reopened slot unavailable");
    commandAgain("play", [&] { return reopenedHud.active; });
    check(reopenedHud.paused && !reopenedHud.hiring && restored.id == id && restored.day == savedDay &&
              restored.workers == savedWorkers && restored.money == savedMoney &&
              std::abs(restored.time - savedTime) < 1e-6,
          "reopened state mismatch");
    const auto initialWait = SDL_GetTicks() + 1000;
    while (SDL_GetTicks() < initialWait) {
        pumpAgain();
        check(!reopenedHud.hiring && restored.workers == savedWorkers && restored.money == savedMoney &&
                  restored.day == savedDay && std::abs(restored.time - savedTime) < 1e-6,
              "reopened pause or hiring changed");
        check(!reopened.reading.view() || reopened.reading.view()->id != "basic.introduction",
              "introduction repeated");
        SDL_Delay(2);
    }
    const bool narrationInitially = reopened.reading.view() && reopened.reading.view()->reading;
    const std::string narrationId = narrationInitially ? reopened.reading.view()->id : "";
    commandAgain("pause", [&] { return !reopenedHud.paused; });
    waitAgain([&] { return restored.day != savedDay || restored.time > savedTime + 1e-5; },
              "reopened clock did not resume");
    check(restored.day == savedDay && restored.workers == savedWorkers && restored.money == savedMoney &&
              !reopenedHud.hiring,
          "reopened hire repeated or changed");
    check(!reopened.reading.view() || reopened.reading.view()->id != "basic.introduction",
          "intro repeated after resume");
    const bool narrationDuringAdvance = narrationInitially && reopened.reading.view() &&
                                        reopened.reading.view()->id == narrationId &&
                                        reopened.reading.view()->reading;
    reopened.close();
    const auto end = SDL_GetTicks() + 15000;
    while (!reopened.collectRetired()) {
        check(SDL_GetTicks() < end, "reopened retirement timeout");
        SDL_Delay(2);
    }
    reopened.shutdown();
    std::cout << "PASS lang=" << (en ? "en" : "es") << " day=" << savedDay << " saved=" << savedTime
              << " resumed=" << restored.time << " workers=" << savedWorkers << " narration=" << narrationId
              << " narrationDuringAdvance=" << narrationDuringAdvance << std::endl;
}
int main() {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_AUDIO)) {
        std::cerr << SDL_GetError() << std::endl;
        return 1;
    }
    int code = 0;
    try {
        const auto *a = std::getenv("WG_NATIVE_THREAD_PAUSED"), *b = std::getenv("WG_NATIVE_THREAD_CLOCK"),
                   *c = std::getenv("WG_NATIVE_TUTORIAL"), *tmp = std::getenv("WG_BETA_TMP");
        check(a && std::string(a) == "1" && b && std::string(b) == "1" && c && std::string(c) == "1",
              "required mode flags missing");
        const auto temp =
            (tmp && *tmp) ? std::filesystem::u8path(tmp) : std::filesystem::temp_directory_path();
        for (bool en : {false, true}) {
            auto path = temp / (std::string("tutorial-clock-") + (en ? "en-" : "es-") +
                                std::to_string(std::random_device{}()));
            check(std::filesystem::create_directory(path), "create private profile");
            exercise(path, en);
            std::filesystem::remove_all(path);
        }
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
