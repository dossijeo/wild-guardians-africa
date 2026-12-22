#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include "tutorial-profile.h"
#include <algorithm>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <iterator>
#include <random>
#include <stdexcept>
#include <string>
using Json = nlohmann::json;
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
static bool contains(const std::vector<std::string> &values, const std::string &key) {
    return std::find(values.begin(), values.end(), key) != values.end();
}
static void exercise(const std::filesystem::path &root, const Json &fixtures, bool en) {
    Profile profile{root};
    TutorialProfileStore progress(root);
    check(progress.read().empty(), "profile not fresh");
    const std::string language = en ? "en" : "es";
    Preferences prefs;
    prefs.english = en;
    auto runSession = [&](const std::string &source, bool first) {
        Campaign game = profile.saveCopy(source);
        const std::string id = game.id;
        WorldFrame frame = generateWorld(game);
        populateWorld(frame, game);
        WorldControls controls;
        controls.open(frame, game, prefs);
        controls.resize(1280, 720);
        auto &h = controls.live;
        LiveWorld world;
        world.open(game, frame, profile, en, 0, h);
        check(h.available, "fixture unavailable");
        auto pump = [&] {
            world.advance(game, frame, controls, false, 0.f);
            check(!world.sessionStopped(), "session stopped");
        };
        auto until = [&](auto predicate, const char *name, unsigned timeout = 30000) {
            const auto end = SDL_GetTicks() + timeout;
            while (!predicate()) {
                pump();
                if (SDL_GetTicks() >= end) {
                    std::cerr << "TIMEOUT phase=" << name << " lang=" << language << " first=" << first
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
        auto command = [&](const char *name, auto predicate) {
            check(controls.action.empty(), "pending command");
            controls.action = name;
            world.command(controls, game);
            until([&] { return controls.action.empty() && !h.busy && predicate(); }, name);
        };
        auto dismiss = [&] {
            auto d = world.reading.dismiss(false);
            check(d && world.requestTutorial(*d), "dismiss not admitted");
            until([&] { return !world.reading.waiting(); }, "dismiss reply");
        };
        command("play", [&] { return h.active; });
        check(h.paused && game.id == id, "session not paused or identity changed");
        if (first) {
            until([&] { return world.reading.view().has_value(); }, "first lesson");
            check(world.reading.view()->id == "mechanic.defenses" &&
                      world.reading.view()->language == language,
                  "defense lesson differs");
            dismiss();
            until([&] { return world.reading.view() && world.reading.view()->id == "magic.growth"; },
                  "growth lesson");
            check(world.reading.view()->language == language && world.reading.view()->reading,
                  "growth language/reading");
            dismiss();
            auto seen = progress.read();
            check(contains(seen, "mechanic.defenses") && contains(seen, "magic.growth") &&
                      !contains(seen, "magic.multiply"),
                  "profile did not persist actual learning");
        } else {
            check(h.hiring, "hiring priority absent");
            const auto beforeTime = game.time;
            const auto beforeMoney = game.money;
            const auto end = SDL_GetTicks() + 900;
            while (SDL_GetTicks() < end) {
                pump();
                check(h.hiring && game.time == beforeTime, "hiring not stable");
                check(!world.reading.view() || world.reading.view()->id != "magic.multiply",
                      "multiply shown during hiring");
                SDL_Delay(2);
            }
            controls.crew = {1, 0, 0, 0};
            command("hire", [&] { return !h.hiring; });
            check(game.money < beforeMoney, "hire not charged");
            until([&] { return world.reading.view() && world.reading.view()->id == "magic.multiply"; },
                  "multiply after hiring");
            check(world.reading.view()->language == language && world.reading.view()->reading,
                  "multiply language/reading");
            check(contains(progress.read(), "magic.growth"), "learned growth lost between sessions");
        }
        world.close();
        const auto end = SDL_GetTicks() + 15000;
        while (!world.collectRetired()) {
            check(SDL_GetTicks() < end, "session retirement");
            SDL_Delay(2);
        }
        world.shutdown();
        // Both snapshots carry the same slot id. Retire only the first test
        // copy after shutdown and keep the actual profile and lesson history.
        if (first) {
            check(profile.load(id).snapshot == source, "first fixture changed");
            profile.erase(id);
            check(contains(progress.read(), "magic.growth"), "slot removal erased progress");
        }
        std::cout << "SESSION PASS lang=" << language << " phase=" << (first ? "learn" : "hiring")
                  << " day=" << game.day << std::endl;
    };
    runSession(fixtures.at("first").get_ref<const std::string &>(), true);
    runSession(fixtures.at("second").get_ref<const std::string &>(), false);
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
        const std::string input{std::istreambuf_iterator<char>(std::cin), {}};
        const auto fixtures = Json::parse(input);
        check(fixtures.at("first").is_string() && fixtures.at("second").is_string(), "fixture input");
        for (bool en : {false, true}) {
            auto path = std::filesystem::u8path(tmp) / (std::string("learn-magic-") + (en ? "en-" : "es-") +
                                                        std::to_string(std::random_device{}()));
            check(std::filesystem::create_directory(path), "create private profile");
            exercise(path, fixtures, en);
        }
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
