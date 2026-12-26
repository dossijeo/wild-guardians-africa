#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <string>

namespace fs = std::filesystem;
static void check(bool v, const char *why) { if (!v) throw std::runtime_error(why); }
static void mode(const char *value) {
    check(_putenv_s("WG_NATIVE_TUTORIAL", value) == 0, "cannot set test environment");
}
struct Session {
    Profile profile;
    Campaign game;
    WorldFrame frame;
    WorldControls controls;
    LiveWorld world;
    Session(Profile p, Campaign c, bool fresh) : profile(std::move(p)), game(std::move(c)) {
        frame = generateWorld(game);
        populateWorld(frame, game);
        controls.open(frame, game, Preferences{});
        controls.resize(1280, 720);
        world.open(game, frame, profile, false, 0.f, controls.live, fresh);
        check(controls.live.available, "campaign not playable");
    }
    ~Session() { world.shutdown(); }
    void pump() {
        world.advance(game, frame, controls, false, .01f);
        check(!world.sessionStopped(), "campaign stopped");
    }
    template <class Predicate> void until(Predicate done, const char *why) {
        const auto limit = SDL_GetTicks() + 30000;
        while (!done()) {
            pump();
            check(SDL_GetTicks() < limit, why);
            SDL_Delay(2);
        }
    }
    void play() {
        controls.action = "play";
        world.command(controls, game);
        until([&] { return controls.live.active && !controls.live.busy; }, "play timeout");
    }
};
static void checkNoReading(Session &s) {
    const auto limit = SDL_GetTicks() + 400;
    while (SDL_GetTicks() < limit) {
        s.pump();
        check(!s.world.reading.view(), "unexpected tutorial on legacy save");
        SDL_Delay(2);
    }
}
int main() {
    SDL_SetMainReady();
    if (!SDL_Init(SDL_INIT_AUDIO)) { std::cerr << SDL_GetError() << '\n'; return 1; }
    try {
        const char *base = std::getenv("WG_BETA_TMP");
        const auto parent = base && *base ? fs::u8path(base) : fs::temp_directory_path();
        const auto root = parent / ("tutorial-resume-" + std::to_string(SDL_GetTicksNS()));
        check(fs::create_directory(root), "cannot create private test profile");
        check(_putenv_s("WG_NATIVE_THREAD_PAUSED", "") == 0 &&
                  _putenv_s("WG_NATIVE_THREAD_CLOCK", "") == 0 &&
                  _putenv_s("WG_SESSION_THREAD_CLOCK", "") == 0, "test clock environment");
        mode("");
        check(!std::getenv("WG_NATIVE_TUTORIAL"), "tutorial override not absent");
        Profile profile{root};
        Campaign initial = profile.prepareStart(0, 0, true)->finish();
        const auto initialBytes = initial.snapshot;
        bool damaged = false;
        const auto before = profile.list(damaged);
        check(!damaged, "initial profile damaged");
        std::string savedId;
        std::string guidedId;
        int savedDay = 0, savedMoney = 0;
        double savedTime = 0;
        {
            Session run(profile, initial, true);
            run.play();
            run.until([&] { return run.world.reading.view().has_value(); }, "initial intro timeout");
            check(run.world.reading.view()->id == "basic.introduction", "fresh intro missing");
            const auto dismiss = run.world.reading.dismiss(false);
            check(dismiss && run.world.requestTutorial(*dismiss), "intro dismissal");
            run.until([&] { return !run.world.reading.waiting(); }, "intro acknowledgement timeout");
            SDL_Event key{};
            key.type = SDL_EVENT_KEY_DOWN;
            key.key.key = SDLK_B;
            run.controls.event(key);
            check(run.controls.guideTool() == "center", "build guide not selected");
            run.until([&] { return run.world.guideTarget().has_value() && run.world.reading.view().has_value(); },
                      "center guide timeout");
            guidedId = run.world.reading.view()->id;
            check(guidedId == "basic.center", "expected center lesson");
            run.controls.action = "save";
            run.world.command(run.controls, run.game);
            check(run.controls.live.busy, "save not admitted");
            run.until([&] { return !run.controls.live.busy && run.controls.live.saveConfirmation; }, "save timeout");
            savedDay = run.game.day; savedMoney = run.game.money; savedTime = run.game.time;
        }
        const auto after = profile.list(damaged);
        check(!damaged && after.size() == before.size() + 1, "saved slot count");
        for (const auto &candidate : after) {
            const bool existed = std::any_of(before.begin(), before.end(), [&](const Campaign &old) {
                return old.id == candidate.id;
            });
            if (!existed) { check(savedId.empty(), "more than one saved copy"); savedId = candidate.id; }
        }
        check(!savedId.empty(), "saved slot missing");
        Campaign restored = profile.load(savedId);
        const auto savedTutorial = nlohmann::json::parse(restored.snapshot).at("tutorial");
        check(savedTutorial.at("step") == "center" &&
                  ((savedTutorial.contains("reading") && savedTutorial.at("reading").is_string() &&
                    savedTutorial.at("reading") == guidedId) ||
                   !savedTutorial.at("seen").empty()), "save lacks started guide state");
        check(restored.id == savedId && restored.day == savedDay && restored.money == savedMoney &&
                  std::abs(restored.time - savedTime) < 1e-6 && profile.load(initial.id).snapshot == initialBytes,
              "saved state or original changed");
        {
            Session run(profile, restored, false);
            run.play();
            run.until([&] { return run.world.reading.view().has_value(); }, "restored guide timeout");
            check(run.world.reading.view()->id == guidedId && !run.world.reading.view()->text.empty() &&
                      run.game.day == savedDay && run.game.money == savedMoney &&
                      run.game.time + 1e-6 >= savedTime, "restored lesson or state differs");
            SDL_Event key{};
            key.type = SDL_EVENT_KEY_DOWN;
            key.key.key = SDLK_B;
            run.controls.event(key);
            check(run.controls.guideTool() == "center", "restored guide tool missing");
            run.until([&] { return run.world.guideTarget().has_value(); }, "restored guide target timeout");
            check(profile.load(savedId).snapshot == restored.snapshot, "opening rewrote saved slot");
        }
        // An old snapshot without history does not silently acquire a tutorial.
        {
            Session run(profile, profile.load(initial.id), false);
            run.play();
            checkNoReading(run);
        }
        // Overrides remain explicit and affect only this test process.
        mode("0");
        {
            Session run(profile, profile.load(initial.id), true);
            run.play();
            checkNoReading(run);
        }
        mode("1");
        {
            Session run(profile, profile.load(initial.id), false);
            run.play();
            run.until([&] { return run.world.reading.view().has_value(); }, "forced intro timeout");
            check(run.world.reading.view()->id == "basic.introduction", "override 1 ignored");
        }
        mode("");
        const auto completedRoot = root / "completed-profile";
        check(fs::create_directory(completedRoot), "completed profile directory");
        Profile completed{completedRoot};
        TutorialProfileStore(completedRoot).add({"basic.complete"});
        {
            Session run(completed, restored, false);
            run.play();
            run.until([&] { return run.world.reading.view().has_value(); }, "completed profile resume timeout");
            check(run.world.reading.view()->id == guidedId, "completed profile erased active lesson");
            const auto seen = TutorialProfileStore(completedRoot).read();
            check(std::find(seen.begin(), seen.end(), "basic.complete") != seen.end(), "completed profile lost");
        }
        std::cout << "PASS real save/reopen, legacy, overrides and completed profile; private root="
                  << root.u8string() << '\n';
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        std::cerr << "FAIL tutorial resume: " << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
