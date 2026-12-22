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

    // Observe the real owner/pipe; a stale sampled in-flight state alone is not proof.
    // The latched owner-thread witness below is set only when save is actually
    // admitted while an advance is pending. No reply is created by the test.
    bool damaged = false;
    const auto prior = profile.list(damaged);
    check(!damaged, "prior slots damaged");
    until(
        [&] {
            const auto status = world.validationStatus();
            return !h.busy && status && status->clockAvailable && status->clock.transportPending &&
                   status->clock.reservedAdvance > 0;
        },
        "no in-flight advance observed");
    const double beforeSaveTime = game.time;
    SDL_Event saveKey{};
    saveKey.type = SDL_EVENT_KEY_DOWN;
    saveKey.key.key = SDLK_S;
    controls.event(saveKey);
    check(controls.action == "save", "real save shortcut did not produce action");
    world.command(controls, game);
    check(h.busy && controls.action.empty(), "save request was not queued");
    // The real UI ignores opening the exit prompt while the command is busy.
    SDL_Event escape{};
    escape.type = SDL_EVENT_KEY_DOWN;
    escape.key.key = SDLK_ESCAPE;
    controls.event(escape);
    SDL_Event tab{};
    tab.type = SDL_EVENT_KEY_DOWN;
    tab.key.key = SDLK_TAB;
    controls.event(tab);
    SDL_Event enter{};
    enter.type = SDL_EVENT_KEY_DOWN;
    enter.key.key = SDLK_RETURN;
    controls.event(enter);
    check(!controls.back, "busy UI unexpectedly returned to menu");
    until(
        [&] {
            const auto status = world.validationStatus();
            return status && status->clockAvailable && status->clock.saveQueuedDuringAdvance;
        },
        "save was not admitted during an advance");
    until([&] { return !h.busy && h.saveConfirmation; }, "save not confirmed");
    const auto slots = profile.list(damaged);
    check(!damaged && slots.size() == prior.size() + 1, "save missing or duplicated");
    std::string savedId;
    for (const auto &candidate : slots) {
        bool existed = false;
        for (const auto &old : prior)
            if (old.id == candidate.id)
                existed = true;
        if (!existed) {
            check(savedId.empty(), "duplicate copy");
            savedId = candidate.id;
        }
    }
    check(!savedId.empty(), "save id missing");
    const Campaign saved = profile.load(savedId);
    const auto savedJson = nlohmann::json::parse(saved.snapshot);
    const auto tutorialBefore = TutorialProfileStore(profile.root).read();
    check(saved.day == game.day && saved.workers == 2 && saved.money == game.money &&
              saved.time + 1e-6 >= beforeSaveTime && savedJson.contains("tutorial"),
          "invalid saved state");
    // Use the ordinary menu gesture after the busy response has been delivered.
    controls.event(escape);
    controls.event(tab);
    controls.event(enter);
    check(controls.back, "return to menu was not admitted after save");
    world.close();
    const Profile other{path / "other"};
    check(std::filesystem::create_directory(other.root), "other profile");
    Campaign otherGame = other.prepareStart(0, 0, true)->finish();
    const auto otherOriginal = otherGame.snapshot;
    WorldFrame otherFrame = generateWorld(otherGame);
    populateWorld(otherFrame, otherGame);
    WorldControls otherControls;
    otherControls.open(otherFrame, otherGame, prefs);
    otherControls.resize(1280, 720);
    auto &otherHud = otherControls.live;
    world.open(otherGame, otherFrame, other, !en, 0, otherHud);
    const auto closingDeadline = SDL_GetTicks() + 30000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < closingDeadline, "first session not retired");
        SDL_Delay(2);
    }
    check(profile.load(savedId).snapshot == saved.snapshot, "saved copy changed after close");
    check(other.load(otherGame.id).snapshot == otherOriginal && !otherHud.saveConfirmation &&
              otherHud.message.empty() && !world.reading.view(),
          "old result contaminated new session");
    const auto tutorialAfter = TutorialProfileStore(profile.root).read();
    for (const auto &record : tutorialBefore)
        check(std::find(tutorialAfter.begin(), tutorialAfter.end(), record) != tutorialAfter.end(),
              "tutorial progress was lost during close");
    otherControls.action = "play";
    world.command(otherControls, otherGame);
    const auto otherDeadline = SDL_GetTicks() + 30000;
    while (!otherHud.active || !world.reading.view()) {
        world.advance(otherGame, otherFrame, otherControls, false, 0.f);
        check(!world.sessionStopped(), "second session stopped");
        check(SDL_GetTicks() < otherDeadline, "second session start timeout");
        SDL_Delay(2);
    }
    check(world.reading.view()->id == "basic.introduction" && !otherHud.saveConfirmation &&
              profile.load(savedId).snapshot == saved.snapshot,
          "new session inherited old effects");
    world.close();
    const auto secondDeadline = SDL_GetTicks() + 30000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < secondDeadline, "second session not retired");
        SDL_Delay(2);
    }
    world.shutdown();

    Campaign restored = profile.load(savedId);
    WorldFrame reopenedFrame = generateWorld(restored);
    populateWorld(reopenedFrame, restored);
    WorldControls reopenedControls;
    reopenedControls.open(reopenedFrame, restored, prefs);
    reopenedControls.resize(1280, 720);
    auto &reopenedHud = reopenedControls.live;
    LiveWorld reopened;
    reopened.open(restored, reopenedFrame, profile, en, 0, reopenedHud);
    check(reopenedHud.available, "saved copy unavailable");
    reopenedControls.action = "play";
    reopened.command(reopenedControls, restored);
    const auto startDeadline = SDL_GetTicks() + 30000;
    while (!reopenedHud.active) {
        reopened.advance(restored, reopenedFrame, reopenedControls, false, 0.f);
        check(!reopened.sessionStopped(), "reopened session stopped");
        check(SDL_GetTicks() < startDeadline, "reopen timeout");
        SDL_Delay(2);
    }
    check(reopenedHud.paused && restored.day == saved.day && restored.workers == saved.workers &&
              restored.money == saved.money && std::abs(restored.time - saved.time) < 1e-6 &&
              (!reopened.reading.view() || reopened.reading.view()->id != "basic.introduction"),
          "reopened state or tutorial mismatch");
    const double reopenedTime = restored.time;
    reopenedControls.action = "pause";
    reopened.command(reopenedControls, restored);
    const auto progressDeadline = SDL_GetTicks() + 30000;
    while (restored.time <= reopenedTime + 1e-5 && restored.day == saved.day) {
        reopened.advance(restored, reopenedFrame, reopenedControls, false, 0.f);
        check(!reopened.sessionStopped(), "reopened clock stopped");
        if (reopened.reading.view() && reopened.reading.view()->reading) {
            auto ticket = reopened.reading.dismiss(false);
            if (ticket)
                reopened.requestTutorial(*ticket);
        }
        check(SDL_GetTicks() < progressDeadline, "reopened clock did not advance");
        SDL_Delay(2);
    }
    reopened.close();
    const auto endDeadline = SDL_GetTicks() + 30000;
    while (!reopened.collectRetired()) {
        check(SDL_GetTicks() < endDeadline, "reopened session did not retire");
        SDL_Delay(2);
    }
    reopened.shutdown();
    std::cout << "PASS menu-save lang=" << (en ? "en" : "es") << " saved=" << saved.time
              << " resumed=" << restored.time << " confirmed=1 same_owner_inflight=1" << std::endl;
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
        check(a && std::string(a) == "1" && b && std::string(b) == "1" && c && std::string(c) == "1" && tmp &&
                  *tmp,
              "required mode flags and isolated launcher scratch missing");
        for (bool en : {false, true}) {
            auto path = std::filesystem::u8path(tmp) / (std::string("menu-save-") + (en ? "en-" : "es-") +
                                                        std::to_string(std::random_device{}()));
            check(std::filesystem::create_directory(path), "create exclusive profile");
            exercise(path, en);
        }
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
