#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include <cstdio>
#include <random>
#include <iostream>
#include <iterator>
#include <stdexcept>

static void check(bool valid, const char *why) {
    if (!valid)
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
    auto &h = controls.live;
    LiveWorld world;
    world.open(game, frame, profile, false, 0, h);
    check(h.available, "No starting village");
    auto submit = [&](const char *action) {
        controls.action = action;
        world.command(controls, game);
        check(controls.action.empty(), "Stale control");
    };
    auto settle = [&] {
        check(h.busy, "Command not accepted");
        auto limit = SDL_GetTicks() + 15000;
        while (h.busy) {
            world.advance(game, frame, controls, false, 0);
            check(SDL_GetTicks() < limit, "Control timeout");
            SDL_Delay(1);
        }
        check(h.active, "Inactive session after command");
    };
    submit("play");
    settle();
    controls.crop = 8;
    submit("plant");
    check(!h.busy && !h.message.empty(), "Invalid crop accepted");
    controls.crop = 0;
    submit("recommended");
    // A second event cannot overwrite the admitted action or be dispatched later.
    submit("save");
    settle();
    check(h.center && !h.saveConfirmation, "Queued command overwritten");
    const auto initialCash = game.money;
    controls.pointX = center.at("x").get<float>() - 6;
    controls.pointZ = center.at("z").get<float>() - 6;
    submit("plant");
    controls.pointX = center.at("x").get<float>();
    controls.pointZ = center.at("z").get<float>();
    settle();
    check(h.hiring && game.money < initialCash, "Plant coordinates not retained");
    controls.crew = {1, 0, 0, 1};
    submit("hire");
    settle();
    check(!h.hiring && game.workers == 2, "Hiring did not complete");
    submit("pause");
    submit("speed");
    check(h.paused && h.speed == 2 && !h.busy, "Local clock control");
    submit("save");
    settle();
    check(h.saveConfirmation, "No saved copy");
    world.close();
    world.shutdown();
}
static void fieldAudio(const std::filesystem::path &path, const std::string &mode) {
    Profile profile{path};
    const std::string snapshot{std::istreambuf_iterator<char>(std::cin), {}};
    Campaign game = profile.saveCopy(snapshot);
    WorldFrame frame = generateWorld(game);
    populateWorld(frame, game);
    WorldControls controls;
    controls.open(frame, game, Preferences{});
    auto &h = controls.live;
    LiveWorld world;
    world.open(game, frame, profile, false, 1, h);
    check(h.available, "Restored watering campaign unavailable");
    controls.action = "play";
    world.command(controls, game);
    auto step = [&](float dt) {
        const auto limit = SDL_GetTicks() + 15000;
        while (!world.advance(game, frame, controls, false, dt)) {
            check(!world.sessionStopped() && SDL_GetTicks() < limit, "Watering step failed");
            dt = 0;
            SDL_Delay(1);
        }
    };
    auto voices = [&](size_t expected) {
        const auto limit = SDL_GetTicks() + 3000;
        while (world.waterStats().voices != expected) {
            check(SDL_GetTicks() < limit, "Water voice timeout");
            SDL_Delay(1);
        }
    };
    step(0);
    check(h.active, "Restored campaign did not start");
    if (mode == "--harvest" || mode == "--late-harvest") {
        const bool late = mode == "--late-harvest";
        if (!late) {
            check(h.hiring, "Day 3 must start at hiring");
            controls.crew = {1, 0, 0, 0};
            controls.action = "hire";
            world.command(controls, game);
            step(0);
            check(!h.hiring && game.workers == 1, "Harvest worker not hired");
        }
        // A new harvest creates an already carried crate. Picking up a loose crate is a separate task.
        const auto balance = game.money;
        bool active = false, carried = false;
        for (int i = 0; i < (late ? 35 : 450); ++i) {
            step(.1f);
            const auto stats = world.waterStats();
            active |= stats.active > 0;
            if (late && active && !stats.active)
                break;
            for (const auto &actor : world.actors())
                carried |= actor.clip == "carry";
            if (!late && carried && game.money > balance)
                break;
        }
        const auto stats = world.waterStats();
        std::cout << "field audio active=" << active << " harvest=" << stats.harvestStarted
                  << " pull=" << stats.pullStarted << " pickup=" << stats.pickupStarted
                  << " cache=" << stats.cacheBytes << " time=" << game.time << "\n";
        if (late)
            check(active && !stats.active && !stats.harvestStarted && !stats.pullStarted,
                  "Late harvest replayed");
        else
            check(carried && game.money > balance && stats.harvestStarted == 1 && !stats.pullStarted &&
                      !stats.pickupStarted,
                  "Expected a single harvest contact followed by direct delivery and sale");
        world.close();
        check(world.waterStats().cacheBytes == 0, "Harvest cache retained");
        world.shutdown();
        return;
    }
    // Only the presentation listener moves. The worker stays on the restored watering task.
    const auto worker = nlohmann::json::parse(snapshot).at("workers").at(0);
    controls.camera.x = worker.at("x").get<float>() + 24.f;
    controls.camera.z = worker.at("z").get<float>();
    bool paused = false;
    for (int i = 0; i < 35; ++i) {
        step(.1f);
        if (!paused && world.waterStats().active) {
            voices(2);
            const auto heard = world.waterStats();
            check(std::abs(heard.lastCanGain - .175f) < .0001f &&
                      std::abs(heard.lastSoilGain - .08f) < .0001f,
                  "Listener distance was not applied exactly once");
            const auto time = game.time;
            controls.action = "pause";
            world.command(controls, game);
            world.advance(game, frame, controls, false, .1f);
            voices(0);
            check(h.paused && game.time == time, "Pause moved clock");
            controls.action = "pause";
            world.command(controls, game);
            world.advance(game, frame, controls, false, 0);
            voices(1);
            check(std::abs(world.waterStats().lastCanGain - .175f) < .0001f, "Resume lost attenuation");
            paused = true;
        }
    }
    voices(0);
    auto stats = world.waterStats();
    check(paused && stats.active == 0 && stats.canStarted == 2 && stats.soilStarted == 1 &&
              stats.cacheBytes == 7 * 44100 * 4,
          "Water playback, PCM or contact count");
    world.close();
    check(world.waterStats().cacheBytes == 0, "Water cache retained at close");
    world.shutdown();
}
int main(int argc, char **argv) {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_AUDIO))
        return 1;
    int result = 0;
    try {
        const auto path = std::filesystem::temp_directory_path() /
                          ("wild-controls-" + std::to_string(std::random_device{}()));
        check(std::filesystem::create_directory(path), "Temporary profile creation");
        try {
            if (argc == 2)
                fieldAudio(path, argv[1]);
            else
                exercise(path);
        } catch (...) {
            std::filesystem::remove_all(path);
            throw;
        }
        std::filesystem::remove_all(path);
    } catch (const std::exception &e) {
        std::fprintf(stderr, "%s\n", e.what());
        result = 1;
    }
    SDL_Quit();
    return result;
}
