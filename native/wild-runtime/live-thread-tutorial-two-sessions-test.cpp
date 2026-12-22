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
            dismiss();
            check(contains(progress.read(), "magic.multiply"), "multiply not learned");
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

    // Third actual checkpoint is a distinct valid game at a later clock. No
    // fields or profile records are fabricated; prior lessons were acknowledged.
    const auto &third = fixtures.at("third").get_ref<const std::string &>();
    Campaign game = profile.saveCopy(third);
    WorldFrame frame = generateWorld(game);
    populateWorld(frame, game);
    WorldControls controls;
    controls.open(frame, game, prefs);
    controls.resize(1280, 720);
    auto &h = controls.live;
    LiveWorld world;
    world.open(game, frame, profile, en, 0, h);
    check(h.available, "third fixture unavailable");
    auto pump = [&] {
        world.advance(game, frame, controls, false, 0.f);
        check(!world.sessionStopped(), "third session stopped");
    };
    auto until = [&](auto condition, const char *label, unsigned timeout = 30000) {
        const auto end = SDL_GetTicks() + timeout;
        while (!condition()) {
            pump();
            if (SDL_GetTicks() >= end) {
                std::cerr << "THIRD TIMEOUT " << label << " lang=" << language
                          << " reading=" << (world.reading.view() ? world.reading.view()->id : "")
                          << " busy=" << h.busy << " message=" << h.message << std::endl;
                throw std::runtime_error(label);
            }
            SDL_Delay(2);
        }
    };
    auto command = [&](const char *name, auto condition) {
        check(controls.action.empty(), "third action pending");
        controls.action = name;
        world.command(controls, game);
        until([&] { return controls.action.empty() && !h.busy && condition(); }, name);
    };
    auto dismiss = [&] {
        auto d = world.reading.dismiss(false);
        check(d && world.requestTutorial(*d), "third dismiss rejected");
        until([&] { return !world.reading.waiting(); }, "third dismiss timeout");
    };
    command("play", [&] { return h.active && world.reading.view().has_value(); });
    check(h.paused, "third session not paused");
    check(world.reading.view()->id == "basic.complete" && world.reading.view()->language == language,
          "third priority differs");
    dismiss();
    until([&] { return world.reading.view() && world.reading.view()->id == "reminder.growth"; },
          "growth reminder");
    check(world.reading.view()->language == language && world.reading.view()->reading, "reminder language");
    dismiss();
    check(!contains(progress.read(), "reminder.growth"), "repeatable reminder in profile");
    bool damaged = false;
    auto prior = profile.list(damaged);
    check(!damaged, "prior slots damaged");
    command("save", [&] { return h.saveConfirmation; });
    auto slots = profile.list(damaged);
    check(!damaged && slots.size() == prior.size() + 1, "third save missing or duplicated");
    std::string savedId;
    for (const auto &candidate : slots) {
        bool old = false;
        for (const auto &p : prior)
            if (p.id == candidate.id)
                old = true;
        if (!old) {
            check(savedId.empty(), "duplicate save");
            savedId = candidate.id;
        }
    }
    check(!savedId.empty(), "saved id missing");
    Campaign restored = profile.load(savedId);
    auto parsed = Json::parse(restored.snapshot);
    check(parsed.at("tutorial").at("shownToday").at("day") == restored.day, "saved day history missing");
    const auto &shown = parsed.at("tutorial").at("shownToday").at("ids");
    check(std::find(shown.begin(), shown.end(), Json("reminder.growth")) != shown.end(),
          "reminder daily history missing");
    world.close();
    const auto end = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < end, "third retirement");
        SDL_Delay(2);
    }
    world.shutdown();
    WorldFrame nextFrame = generateWorld(restored);
    populateWorld(nextFrame, restored);
    WorldControls next;
    next.open(nextFrame, restored, prefs);
    next.resize(1280, 720);
    auto &nh = next.live;
    LiveWorld reopened;
    reopened.open(restored, nextFrame, profile, en, 0, nh);
    next.action = "play";
    reopened.command(next, restored);
    const auto openEnd = SDL_GetTicks() + 30000;
    while (!nh.active || nh.busy || !next.action.empty()) {
        reopened.advance(restored, nextFrame, next, false, 0.f);
        check(!reopened.sessionStopped() && SDL_GetTicks() < openEnd, "reopen timeout");
        SDL_Delay(2);
    }
    check(restored.id == savedId && nh.paused, "reopen identity");
    const auto observeEnd = SDL_GetTicks() + 1500;
    while (SDL_GetTicks() < observeEnd) {
        reopened.advance(restored, nextFrame, next, false, 0.f);
        check(!reopened.sessionStopped(), "reopen stopped");
        check(!reopened.reading.view() || reopened.reading.view()->id != "reminder.growth",
              "growth reminder repeated");
        SDL_Delay(2);
    }
    reopened.close();
    const auto closeEnd = SDL_GetTicks() + 15000;
    while (!reopened.collectRetired()) {
        check(SDL_GetTicks() < closeEnd, "reopen retirement");
        SDL_Delay(2);
    }
    reopened.shutdown();
    std::cout << "GROWTH REMINDER PASS lang=" << language << " day=" << restored.day << std::endl;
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
        check(fixtures.at("first").is_string() && fixtures.at("second").is_string() &&
                  fixtures.at("third").is_string(),
              "fixture input");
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
