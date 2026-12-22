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
static void exercise(const std::filesystem::path &path) {
    Profile profile{path};
    Campaign game = profile.prepareStart(0, 0, true)->finish();
    const auto center = nlohmann::json::parse(game.snapshot).at("villages").at(0).at("center");
    WorldFrame frame = generateWorld(game);
    populateWorld(frame, game);
    WorldControls controls;
    controls.open(frame, game, Preferences{});
    controls.resize(1280, 720);
    auto &hud = controls.live;
    LiveWorld world;
    world.open(game, frame, profile, false, 0, hud);
    check(hud.available, "starting village unavailable");
    auto pump = [&] {
        world.advance(game, frame, controls, false, 0.f);
        check(!world.sessionStopped(), "session stopped");
    };
    auto until = [&](auto condition, const char *name, unsigned timeout = 30000) {
        const auto end = SDL_GetTicks() + timeout;
        while (!condition()) {
            pump();
            if (SDL_GetTicks() >= end) {
                std::cerr << "TIMEOUT " << name << " action=" << controls.action << " busy=" << hud.busy
                          << " paused=" << hud.paused << " speed=" << hud.speed << " day=" << game.day
                          << " time=" << game.time << " message=" << hud.message << std::endl;
                throw std::runtime_error(name);
            }
            SDL_Delay(2);
        }
    };
    auto command = [&](const char *name, auto done) {
        check(controls.action.empty(), "previous action remains");
        controls.action = name;
        world.command(controls, game);
        until([&] { return controls.action.empty() && !hud.busy && done(); }, name);
    };
    command("play", [&] { return hud.active; });
    check(hud.paused, "session must start paused");
    const int initialDay = game.day;
    const double initialTime = game.time;
    auto hold = SDL_GetTicks() + 700;
    while (SDL_GetTicks() < hold) {
        pump();
        check(game.day == initialDay && std::abs(game.time - initialTime) < 1e-6,
              "initial paused clock changed");
        SDL_Delay(2);
    }
    const int initialMoney = game.money;
    command("recommended", [&] { return hud.center; });
    check(game.money < initialMoney, "center not purchased");
    controls.crop = 0;
    controls.pointX = center.at("x").get<float>() - 6;
    controls.pointZ = center.at("z").get<float>() - 6;
    const int afterCenter = game.money;
    command("plant", [&] { return hud.hiring; });
    check(game.money < afterCenter, "plant not purchased");
    controls.crew = {1, 0, 0, 1};
    const int afterPlant = game.money;
    command("hire", [&] { return !hud.hiring && game.workers == 2; });
    check(game.money < afterPlant, "hire not charged");
    check(hud.paused, "hiring changed local pause");
    const double before = game.time;
    command("pause", [&] { return !hud.paused; });
    until([&] { return game.day != initialDay || game.time > before + 1e-5; }, "no confirmed advancement");
    check(game.day == initialDay, "day changed unexpectedly");
    const double one = game.time;
    command("speed", [&] { return hud.speed == 2; });
    until([&] { return game.day != initialDay || game.time > one + 1e-5; }, "no advancement at 2x");
    check(game.day == initialDay, "day changed unexpectedly at 2x");
    const double two = game.time;
    command("speed", [&] { return hud.speed == 5; });
    pump();
    until([&] { return game.time > two + 1e-5; }, "no advancement at 5x");
    // No calls to LiveWorld and no frame deltas while the owner runs.
    const double lastView = game.time;
    SDL_Delay(250);
    pump();
    check(game.day == initialDay && game.time > lastView + 1e-5, "no newer publication without polling");
    command("pause", [&] { return hud.paused; });
    // The pause request and an outstanding confirmed advance may cross. Wait for
    // natural draining, then demand a stable interval; no equality with wall time.
    double sample = game.time;
    auto stableSince = SDL_GetTicks();
    const auto deadline = SDL_GetTicks() + 30000;
    while (SDL_GetTicks() - stableSince < 1000) {
        pump();
        check(game.day == initialDay, "day changed while pausing");
        if (std::abs(game.time - sample) > 1e-6) {
            sample = game.time;
            stableSince = SDL_GetTicks();
        }
        check(SDL_GetTicks() < deadline, "pause did not settle");
        SDL_Delay(2);
    }
    const double frozen = game.time;
    const int money = game.money, workers = game.workers, day = game.day;
    bool damaged = false;
    auto prior = profile.list(damaged);
    check(!damaged, "prior slot damage");
    command("save", [&] { return hud.saveConfirmation; });
    auto slots = profile.list(damaged);
    check(!damaged && slots.size() == prior.size() + 1, "save count");
    std::string id;
    for (const auto &candidate : slots) {
        bool existed = false;
        for (const auto &old : prior)
            if (old.id == candidate.id)
                existed = true;
        if (!existed) {
            check(id.empty(), "duplicate save");
            id = candidate.id;
        }
    }
    check(!id.empty(), "missing slot");
    const Campaign restored = profile.load(id);
    check(restored.id == id && restored.day == day && restored.money == money &&
              restored.workers == workers && std::abs(restored.time - frozen) < 1e-6,
          "restored state mismatch");
    const auto post = SDL_GetTicks() + 500;
    while (SDL_GetTicks() < post) {
        pump();
        check(game.day == day && std::abs(game.time - frozen) < 1e-6, "clock resumed during save");
        SDL_Delay(2);
    }
    world.close();
    const auto untilClosed = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < untilClosed, "retirement timeout");
        SDL_Delay(2);
    }
    world.shutdown();
    std::cout << "PASS day=" << day << " first=" << before << " at1=" << one << " paused=" << frozen
              << " speed=5 slots=" << slots.size() << std::endl;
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
        check(a && std::string(a) == "1" && b && std::string(b) == "1" && c && std::string(c) == "0",
              "required mode flags missing");
        auto path = (tmp && *tmp ? std::filesystem::u8path(tmp) : std::filesystem::temp_directory_path()) /
                    ("clock-profile-" + std::to_string(std::random_device{}()));
        check(std::filesystem::create_directory(path), "create private profile");
        exercise(path);
        std::filesystem::remove_all(path);
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
