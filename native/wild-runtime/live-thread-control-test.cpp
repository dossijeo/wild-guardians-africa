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
static void exercise(const std::filesystem::path &path, bool english) {
    Profile profile{path};
    Campaign game = profile.prepareStart(0, 0, true)->finish();
    const auto center = nlohmann::json::parse(game.snapshot).at("villages").at(0).at("center");
    WorldFrame frame = generateWorld(game);
    populateWorld(frame, game);
    WorldControls controls;
    Preferences preferences;
    preferences.english = english;
    controls.open(frame, game, preferences);
    controls.resize(1280, 720);
    auto &hud = controls.live;
    LiveWorld world;
    world.open(game, frame, profile, english, 0, hud);
    check(hud.available, "starting village unavailable");
    auto pump = [&](float dt = 0.f) {
        world.advance(game, frame, controls, false, dt);
        check(!world.sessionStopped(), "session stopped");
    };
    auto until = [&](auto predicate, const char *failure, unsigned ms = 30000) {
        const auto limit = SDL_GetTicks() + ms;
        while (!predicate()) {
            pump(.05f);
            if (SDL_GetTicks() >= limit) {
                std::cerr << "TIMEOUT phase=" << failure << " lang=" << (english ? "en" : "es")
                          << " action=" << controls.action << " busy=" << hud.busy << " active=" << hud.active
                          << " hiring=" << hud.hiring << " center=" << hud.center << " day=" << game.day
                          << " time=" << game.time << " message=" << hud.message << std::endl;
                throw std::runtime_error(failure);
            }
            SDL_Delay(2);
        }
    };
    bool captured = false;
    auto command = [&](const char *name, auto complete) {
        check(controls.action.empty(), "previous action remains");
        controls.action = name;
        world.command(controls, game);
        if (!captured && !controls.action.empty()) {
            // Durable runner log: no GPU or framebuffer exists in this test.
            std::cout << "DEFER_CAPTURE lang=" << (english ? "en" : "es") << " action=" << controls.action
                      << " busy=" << hud.busy << " day=" << game.day << " time=" << game.time << std::endl;
            captured = true;
        }
        until([&] { return controls.action.empty() && !hud.busy && complete(); }, name);
    };
    command("play", [&] { return hud.active && world.reading.view().has_value(); });
    check(world.reading.view()->id == "basic.introduction" &&
              world.reading.view()->language == (english ? "en" : "es"),
          "introduction/language");
    check(hud.paused, "Thread did not start paused");
    const auto day = game.day;
    const auto initialTime = game.time;
    const auto hold = SDL_GetTicks() + 700;
    while (SDL_GetTicks() < hold) {
        pump(.1f);
        check(game.day == day && std::abs(game.time - initialTime) < 1e-6, "paused clock advanced");
        SDL_Delay(2);
    }
    auto ticket = world.reading.dismiss(false);
    check(ticket && world.requestTutorial(*ticket), "intro dismiss admission");
    until([&] { return !world.reading.waiting(); }, "intro dismiss timeout");
    // The ordinary build shortcut must produce a confirmed guide.
    SDL_Event key{};
    key.type = SDL_EVENT_KEY_DOWN;
    key.key.key = SDLK_B;
    controls.event(key);
    check(controls.guideTool() == "center", "Missing build tool");
    until([&] { return world.guideTarget().has_value(); }, "Center guide not confirmed");
    const auto money = game.money;
    command("recommended", [&] { return hud.center; });
    check(game.money < money, "center did not cost money");
    const auto afterCenter = game.money;
    controls.crop = 0;
    controls.pointX = center.at("x").get<float>() - 6;
    controls.pointZ = center.at("z").get<float>() - 6;
    command("plant", [&] { return hud.hiring; });
    check(game.money < afterCenter, "plant did not cost money");
    check(world.reading.view() && world.reading.view()->id == "basic.hiring", "Missing hiring narration");
    const auto afterPlant = game.money;
    controls.crew = {1, 0, 0, 1};
    command("hire", [&] { return !hud.hiring && game.workers == 2; });
    check(game.money < afterPlant, "hire did not cost money");
    check(world.reading.view() && world.reading.view()->id == "basic.work", "Stale hiring narration");
    const auto confirmedMoney = game.money;
    const auto confirmedWorkers = game.workers;
    const auto confirmedDay = game.day;
    const auto confirmedTime = game.time;
    bool damaged = false;
    auto before = profile.list(damaged);
    check(!damaged, "initial slots damaged");
    command("save", [&] { return hud.saveConfirmation; });
    auto after = profile.list(damaged);
    check(!damaged && after.size() == before.size() + 1, "save slot missing or duplicated");
    std::string savedId;
    for (const auto &candidate : after) {
        bool existed = false;
        for (const auto &old : before)
            if (old.id == candidate.id)
                existed = true;
        if (!existed) {
            check(savedId.empty(), "duplicate new slot");
            savedId = candidate.id;
        }
    }
    check(!savedId.empty(), "new slot identity");
    Campaign restored = profile.load(savedId);
    check(restored.id == savedId && restored.day == confirmedDay && restored.workers == confirmedWorkers &&
              restored.money == confirmedMoney && std::abs(restored.time - confirmedTime) < 1e-6,
          "loaded slot differs");
    // Leave before dispatch in ES and just after admission in EN. Only run
    // the same retirement pump as the menu, with a different profile open.
    controls.action = "save";
    world.command(controls, game);
    check(hud.busy, "Exit save not admitted");
    if (english)
        pump();
    world.close();
    const Profile next{path / "other"};
    std::filesystem::create_directory(next.root);
    world.open(game, frame, next, !english, 0, hud);
    const auto limit = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < limit, "Closing session did not retire");
        SDL_Delay(1);
    }
    auto finalSlots = profile.list(damaged);
    check(!damaged && finalSlots.size() == after.size() + 1, "Late save missing or duplicated");
    check(next.list(damaged).empty() && !damaged && !hud.saveConfirmation && hud.message.empty() &&
              !world.reading.view(),
          "Retired session leaked");
    check(profile.load(savedId).snapshot == restored.snapshot, "Earlier slot changed");
    world.close();
    world.shutdown();
    std::cout << "PASS lang=" << (english ? "en" : "es") << " day=" << restored.day
              << " workers=" << restored.workers << " slots=" << after.size() << " deferred=" << captured
              << std::endl;
}
int main() {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_AUDIO)) {
        std::cerr << SDL_GetError() << '\n';
        return 1;
    }
    int result = 0;
    try {
        const auto *thread = std::getenv("WG_NATIVE_THREAD_PAUSED"),
                   *tutorial = std::getenv("WG_NATIVE_TUTORIAL"), *base = std::getenv("WG_BETA_TMP");
        check(thread && std::string(thread) == "1" && tutorial && std::string(tutorial) == "1",
              "required mode flags missing");

        for (bool english : {false, true}) {
            auto path =
                (base && *base ? std::filesystem::u8path(base) : std::filesystem::temp_directory_path()) /
                (std::string("live-thread-") + (english ? "en-" : "es-") +
                 std::to_string(std::random_device{}()));
            check(std::filesystem::create_directory(path), "create private profile");
            exercise(path, english);
            std::filesystem::remove_all(path);
        }
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        result = 1;
    }
    SDL_Quit();
    return result;
}
