#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include "tutorial-profile.h"
#include "tutorial-narrator.h"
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
static void run(const std::filesystem::path &root, const std::string &snapshot, bool en,
                const std::filesystem::path &clips) {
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
    // Higher-priority, genuinely presented lessons can precede the shield lesson.
    for (int i = 0; i < 5 && world.reading.view() && world.reading.view()->id != "magic.shield"; i++) {
        std::cout << "PRECEDING " << world.reading.view()->id << std::endl;
        dismiss();
        until([&] { return world.reading.view().has_value(); }, "next lesson");
    }
    check(world.reading.view() && world.reading.view()->id == "magic.shield" &&
              world.reading.view()->language == (en ? "en" : "es"),
          "fixture did not expose shield lesson");
    TutorialVoice voice(clips);
    TutorialNarrator narrator(voice);
    const auto voiceEnd = SDL_GetTicks() + 10000;
    TutorialVoice::Observation old{};
    for (;;) {
        pump();
        check(!narrator.sync(world.reading, true, true, true, 1.f), "unexpected completion");
        old = voice.poll();
        if (old.status == TutorialVoice::Status::unavailable)
            throw std::runtime_error(old.error);
        if (old.status == TutorialVoice::Status::playing && old.voiceId == (en ? "EN_12" : "ES_12"))
            break;
        check(SDL_GetTicks() < voiceEnd, "voice timeout");
        SDL_Delay(2);
    }
    check(h.paused, "manual pause missing");
    const auto before = old.playedSeconds;
    SDL_Delay(150);
    check(voice.poll().playedSeconds > before + .02, "voice did not play");
    narrator.manualAdvance(world.reading);
    check(voice.poll().status == TutorialVoice::Status::idle, "voice not interrupted");
    dismiss();
    check(h.paused, "dismiss lost manual pause");
    auto records = progress.read();
    check(std::find(records.begin(), records.end(), "magic.shield") != records.end(), "lesson not persisted");
    narrator.close();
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
    const auto saved = nlohmann::json::parse(restored.snapshot);
    check(saved.at("raid").at("id") == "raid-1-night" &&
              saved.at("tutorial").at("magicReminders").at("shieldRaid") == "raid-1-night",
          "raid reminder memo missing");
    const auto &shown = saved.at("tutorial").at("shownToday");
    check(shown.at("day") == day && std::find(shown.at("ids").begin(), shown.at("ids").end(),
                                              nlohmann::json("magic.shield")) != shown.at("ids").end(),
          "daily reminder record missing");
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
        check(!reopened.sessionStopped() && nh.paused, "reopen stopped or not paused");
        check(!reopened.reading.view() || reopened.reading.view()->id != "magic.shield",
              "shield lesson repeated");
        SDL_Delay(2);
    }
    auto after = progress.read();
    check(std::find(after.begin(), after.end(), "magic.shield") != after.end(),
          "shield lesson missing from profile");
    reopened.close();
    const auto closeEnd = SDL_GetTicks() + 15000;
    while (!reopened.collectRetired()) {
        check(SDL_GetTicks() < closeEnd, "reopen retirement");
        SDL_Delay(2);
    }
    reopened.shutdown();
    std::cout << "PASS shield-reminder lang=" << (en ? "en" : "es") << " day=" << day << " time=" << time
              << std::endl;
}
int main(int argc, char **argv) {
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
        check(tmp && *tmp && argc == 2, "private temp and tutorial audio path required");
        const std::string snapshot{std::istreambuf_iterator<char>(std::cin), {}};
        check(!snapshot.empty(), "fixture missing from stdin");
        for (bool en : {false, true}) {
            auto path =
                std::filesystem::u8path(tmp) / (std::string("shield-reminder-") + (en ? "en-" : "es-") +
                                                std::to_string(std::random_device{}()));
            check(std::filesystem::create_directory(path), "create private profile");
            run(path, snapshot, en, std::filesystem::u8path(argv[1]));
        }
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
