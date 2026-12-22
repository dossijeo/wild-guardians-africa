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
    world.close();
    const auto end = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < end, "retirement timeout");
        SDL_Delay(2);
    }
    world.shutdown();
    std::cout << "PASS lang=" << (en ? "en" : "es") << " intro=" << introTime << " hired=" << hiredTime
              << " resumed=" << game.time << std::endl;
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
