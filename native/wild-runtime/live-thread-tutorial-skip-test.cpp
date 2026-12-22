#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include "tutorial-profile.h"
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
static void play(const std::filesystem::path &root, bool en, bool allowed) {
    Profile profile{root};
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
    bool skipped = false;
    auto pump = [&] {
        world.advance(game, frame, controls, false, 0.f);
        check(!world.sessionStopped(), "session stopped");
        if (skipped && world.reading.view())
            check(world.reading.view()->id.rfind("basic.", 0) != 0, "basic tutorial resumed after skip");
    };
    auto until = [&](auto condition, const char *name, unsigned timeout = 30000) {
        const auto end = SDL_GetTicks() + timeout;
        while (!condition()) {
            pump();
            if (SDL_GetTicks() >= end) {
                std::cerr << "TIMEOUT phase=" << name << " lang=" << (en ? "en" : "es")
                          << " allowed=" << allowed << " action=" << controls.action << " busy=" << h.busy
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
    command("play", [&] { return h.active && world.reading.view().has_value(); });
    check(world.reading.view()->id == "basic.introduction" &&
              world.reading.view()->language == (en ? "en" : "es") &&
              world.reading.view()->canSkip == allowed,
          "intro eligibility");
    auto ticket = world.reading.dismiss(false, true);
    if (!allowed) {
        check(!ticket && !world.reading.waiting(), "fresh profile accepted skip");
        for (int i = 0; i < 100; i++) {
            pump();
            check(world.reading.view() && world.reading.view()->id == "basic.introduction",
                  "rejected skip changed intro");
            SDL_Delay(2);
        }
    } else {
        check(ticket && world.requestTutorial(*ticket), "eligible skip rejected");
        until([&] { return !world.reading.waiting(); }, "skip outcome");
        skipped = true;
        const auto end = SDL_GetTicks() + 600;
        while (SDL_GetTicks() < end) {
            pump();
            check(!world.reading.view() || world.reading.view()->id != "basic.introduction",
                  "intro repeated after skip");
            SDL_Delay(2);
        }
        const int initialMoney = game.money;
        command("recommended", [&] { return h.center; });
        check(game.money < initialMoney, "cannot build after skip");
        controls.crop = 0;
        controls.pointX = center.at("x").get<float>() - 6;
        controls.pointZ = center.at("z").get<float>() - 6;
        command("plant", [&] { return h.hiring; });
        controls.crew = {1, 0, 0, 1};
        command("hire", [&] { return !h.hiring && game.workers == 2; });
        command("pause", [&] { return !h.paused; });
        const double saved = game.time;
        until([&] { return game.time > saved; }, "clock after skip");
    }
    world.close();
    const auto end = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < end, "retirement timeout");
        SDL_Delay(2);
    }
    world.shutdown();
    std::cout << "PASS lang=" << (en ? "en" : "es") << " skip=" << allowed << " workers=" << game.workers
              << std::endl;
}
static void scenario(const std::filesystem::path &base, bool en) {
    const auto root = base / (en ? "en-primary" : "es-primary"),
               other = base / (en ? "en-other" : "es-other");
    check(std::filesystem::create_directory(root) && std::filesystem::create_directory(other),
          "profile dirs");
    TutorialProfileStore mainProgress(root), otherProgress(other);
    check(mainProgress.read().empty() && otherProgress.read().empty(), "profiles not fresh");
    play(root, en, false);
    // The public persisted-progress API supplies the antecedent in lieu of a long
    // full tutorial. It does not claim that completion was earned in this run.
    mainProgress.add({"basic.complete"});
    check(otherProgress.read().empty(), "other profile contaminated");
    play(root, en, true);
    check(otherProgress.read().empty(), "other profile changed by skip");
    play(other, en, false);
    check(otherProgress.read().empty(), "other profile changed by failed skip");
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
        auto base = temp / ("tutorial-skip-" + std::to_string(std::random_device{}()));
        check(std::filesystem::create_directory(base), "create temp");
        scenario(base, false);
        scenario(base, true);
        std::filesystem::remove_all(base);
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
