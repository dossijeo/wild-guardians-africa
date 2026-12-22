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
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
static void run(const std::filesystem::path &root, const std::string &snapshot, bool en) {
    Profile profile{root};
    TutorialProfileStore progress(root);
    check(progress.read().empty(), "profile not fresh");
    Campaign game = profile.saveCopy(snapshot);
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
                std::cerr << "TIMEOUT " << name << " lang=" << (en ? "en" : "es")
                          << " action=" << controls.action << " busy=" << h.busy << " paused=" << h.paused
                          << " hiring=" << h.hiring
                          << " reading=" << (world.reading.view() ? world.reading.view()->id : "")
                          << " time=" << game.time << " message=" << h.message << std::endl;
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
    command("play", [&] { return h.active && world.reading.view().has_value(); });
    check(h.paused, "session not paused");
    // Higher-priority, genuinely presented lessons can precede the raid lesson.
    for (int i = 0; i < 5 && world.reading.view() && world.reading.view()->id != "mechanic.first-raid"; i++) {
        std::cout << "PRECEDING " << world.reading.view()->id << std::endl;
        dismiss();
        until([&] { return world.reading.view().has_value(); }, "next lesson");
    }
    check(world.reading.view() && world.reading.view()->id == "mechanic.first-raid" &&
              world.reading.view()->language == (en ? "en" : "es"),
          "fixture did not expose first raid lesson");
    dismiss();
    auto records = progress.read();
    check(std::find(records.begin(), records.end(), "mechanic.first-raid") != records.end(),
          "raid lesson not persisted");
    bool damaged = false;
    auto prior = profile.list(damaged);
    check(!damaged, "prior slots damaged");
    command("save", [&] { return h.saveConfirmation; });
    auto slots = profile.list(damaged);
    check(!damaged && slots.size() == prior.size() + 1, "save missing or duplicate");
    std::string id;
    for (const auto &candidate : slots) {
        bool old = false;
        for (const auto &p : prior)
            if (p.id == candidate.id)
                old = true;
        if (!old) {
            check(id.empty(), "duplicate slot");
            id = candidate.id;
        }
    }
    check(!id.empty(), "saved slot missing");
    Campaign restored = profile.load(id);
    const auto day = restored.day;
    const auto time = restored.time;
    world.close();
    const auto end = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < end, "first retirement");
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
    const auto startEnd = SDL_GetTicks() + 30000;
    while (!nh.active || nh.busy || !next.action.empty()) {
        reopened.advance(restored, nextFrame, next, false, 0.f);
        check(!reopened.sessionStopped() && SDL_GetTicks() < startEnd, "reopen timeout");
        SDL_Delay(2);
    }
    check(restored.id == id && restored.day == day && restored.time == time && nh.paused,
          "reopened slot mismatch");
    const auto observeEnd = SDL_GetTicks() + 1500;
    while (SDL_GetTicks() < observeEnd) {
        reopened.advance(restored, nextFrame, next, false, 0.f);
        check(!reopened.sessionStopped(), "reopen stopped");
        check(!reopened.reading.view() || reopened.reading.view()->id != "mechanic.first-raid",
              "raid lesson repeated");
        SDL_Delay(2);
    }
    auto after = progress.read();
    check(std::find(after.begin(), after.end(), "mechanic.first-raid") != after.end(), "record lost");
    reopened.close();
    const auto closeEnd = SDL_GetTicks() + 15000;
    while (!reopened.collectRetired()) {
        check(SDL_GetTicks() < closeEnd, "reopen retirement");
        SDL_Delay(2);
    }
    reopened.shutdown();
    std::cout << "PASS first-raid lang=" << (en ? "en" : "es") << " day=" << day << " time=" << time
              << std::endl;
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
        const std::string snapshot{std::istreambuf_iterator<char>(std::cin), {}};
        check(!snapshot.empty(), "fixture missing from stdin");
        for (bool en : {false, true}) {
            auto path = temp / (std::string("raid-lesson-") + (en ? "en-" : "es-") +
                                std::to_string(std::random_device{}()));
            check(std::filesystem::create_directory(path), "create private profile");
            run(path, snapshot, en);
            std::filesystem::remove_all(path);
        }
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
