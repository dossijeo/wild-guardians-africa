#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include "tutorial-routing.h"
#include <cmath>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <optional>
#include <random>
#include <stdexcept>
#include <string>
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
static void exercise(const std::filesystem::path &root, bool en) {
    Profile profile{root};
    Campaign game = profile.prepareStart(0, 0, true)->finish();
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
    TutorialRouting routing(world.reading);
    auto pump = [&] {
        world.advance(game, frame, controls, false, 0.f);
        check(!world.sessionStopped(), "session stopped");
    };
    auto until = [&](auto predicate, const char *name, unsigned timeout = 30000) {
        const auto end = SDL_GetTicks() + timeout;
        while (!predicate()) {
            pump();
            if (SDL_GetTicks() >= end) {
                std::cerr << "TIMEOUT " << name << " lang=" << (en ? "en" : "es")
                          << " action=" << controls.action << " busy=" << h.busy << " paused=" << h.paused
                          << " reading=" << (world.reading.view() ? world.reading.view()->id : "")
                          << " time=" << game.time << " message=" << h.message << std::endl;
                throw std::runtime_error(name);
            }
            SDL_Delay(2);
        }
    };
    auto command = [&](const char *name, auto ready) {
        check(controls.action.empty(), "pending command");
        controls.action = name;
        world.command(controls, game);
        until([&] { return controls.action.empty() && !h.busy && ready(); }, name);
    };
    auto settle = [&](const char *why) {
        double sample = game.time;
        auto stable = SDL_GetTicks();
        const auto end = SDL_GetTicks() + 30000;
        const int day = game.day;
        while (SDL_GetTicks() - stable < 800) {
            pump();
            check(game.day == day, why);
            if (std::abs(game.time - sample) > 1e-6) {
                sample = game.time;
                stable = SDL_GetTicks();
            }
            check(SDL_GetTicks() < end, why);
            SDL_Delay(2);
        }
        return sample;
    };
    command("play", [&] { return h.active && world.reading.view().has_value(); });
    check(h.paused && world.reading.view()->id == "basic.introduction" &&
              world.reading.view()->language == (en ? "en" : "es"),
          "initial reading");
    const double start = game.time;
    command("pause", [&] { return !h.paused; });
    until([&] { return game.time > start + 1e-5; }, "clock did not start");
    command("pause", [&] { return h.paused; });
    const double pausedTime = settle("manual pause not drained");
    check(world.reading.view().has_value(), "lost reading during pause");
    const auto priorId = world.reading.view()->id;
    std::optional<TutorialDismiss> request;
    SDL_Event key{};
    key.type = SDL_EVENT_KEY_DOWN;
    key.key.key = SDLK_F6;
    check(routing.event(key, 1280, 720, true, request) && !request, "focus tutorial");
    SDL_Event focus{};
    focus.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    check(!routing.event(focus, 1280, 720, true, request), "focus lost routed");
    controls.event(focus);
    key.key.key = SDLK_RETURN;
    check(!routing.event(key, 1280, 720, true, request) && !request, "focus loss retained keyboard capture");
    check(h.paused && world.reading.view() && world.reading.view()->id == priorId,
          "reading changed on focus loss");
    // The app sends suspend for hidden/minimized, not for mere focus loss.
    world.suspend(true);
    check(std::abs(settle("suspend not drained") - pausedTime) < 1e-6, "manual paused time changed");
    world.suspend(false);
    SDL_Event gained{};
    gained.type = SDL_EVENT_WINDOW_FOCUS_GAINED;
    controls.event(gained);
    routing.event(gained, 1280, 720, true, request);
    check(h.paused && std::abs(settle("manual pause lost on restore") - pausedTime) < 1e-6,
          "restore resumed manual pause");
    key.key.key = SDLK_F6;
    check(routing.event(key, 1280, 720, true, request), "refocus tutorial");
    key.key.key = SDLK_RETURN;
    for (int i = 0; i < 20 && !request; i++)
        check(routing.event(key, 1280, 720, true, request), "tutorial key not routed");
    check(request && world.requestTutorial(*request), "dismiss after restore rejected");
    until([&] { return !world.reading.waiting(); }, "dismiss timeout");
    until([&] { return world.reading.view() && world.reading.view()->id == "basic.center"; },
          "center lesson missing");
    SDL_Event build{};
    build.type = SDL_EVENT_KEY_DOWN;
    build.key.key = SDLK_B;
    controls.event(build);
    check(controls.guideTool() == "center", "build control lost");
    until([&] { return world.guideTarget().has_value(); }, "guide missing after restore");
    const double before = game.time;
    command("pause", [&] { return !h.paused; });
    until([&] { return game.time > before + 1e-5; }, "resume after focus");
    world.suspend(true);
    const double suspendedTime = settle("running suspend not drained");
    check(!h.paused, "suspension changed manual pause");
    world.suspend(false);
    until([&] { return game.time > suspendedTime + 1e-5; }, "restore while running");
    const int money = game.money;
    command("recommended", [&] { return h.center; });
    check(game.money < money, "build control did not work");
    check(!world.reading.view() || world.reading.view()->id != "basic.introduction", "intro repeated");
    world.close();
    const auto end = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < end, "retirement timeout");
        SDL_Delay(2);
    }
    world.shutdown();
    std::cout << "PASS lang=" << (en ? "en" : "es") << " paused=" << pausedTime
              << " suspended=" << suspendedTime << " resumed=" << game.time << std::endl;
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
        check(tmp && *tmp, "private temp required");
        for (bool en : {false, true}) {
            auto path = std::filesystem::u8path(tmp) / (std::string("focus-reading-") + (en ? "en-" : "es-") +
                                                        std::to_string(std::random_device{}()));
            check(std::filesystem::create_directory(path), "create private profile");
            exercise(path, en);
        }
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
