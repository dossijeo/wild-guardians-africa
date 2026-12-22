#define SDL_MAIN_HANDLED
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include "tutorial-narrator.h"
#include "tutorial-panel.h"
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
static void exercise(const std::filesystem::path &root, const std::filesystem::path &clips, bool en) {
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
    TutorialVoice voice(clips);
    TutorialNarrator narrator(voice);
    TutorialPanel panel(world.reading);
    auto pump = [&] {
        world.advance(game, frame, controls, false, 0.f);
        check(!world.sessionStopped(), "session stopped");
    };
    auto until = [&](auto predicate, const char *name, unsigned timeout = 30000) {
        const auto end = SDL_GetTicks() + timeout;
        while (!predicate()) {
            pump();
            if (SDL_GetTicks() >= end) {
                std::cerr << "TIMEOUT phase=" << name << " lang=" << (en ? "en" : "es")
                          << " action=" << controls.action << " busy=" << h.busy << " hiring=" << h.hiring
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
    auto observe = [&](const std::string &id) {
        const auto end = SDL_GetTicks() + 10000;
        for (;;) {
            pump();
            check(!narrator.sync(world.reading, true, true, true, 1.f), "unexpected voice completion");
            auto v = voice.poll();
            if (v.status == TutorialVoice::Status::unavailable)
                throw std::runtime_error(v.error);
            if (v.status == TutorialVoice::Status::playing && v.voiceId == id)
                return v;
            check(SDL_GetTicks() < end, "voice load timeout");
            SDL_Delay(2);
        }
    };
    command("play", [&] { return h.active && world.reading.view().has_value(); });
    check(h.paused && world.reading.view()->id == "basic.introduction", "intro missing");
    auto intro = world.reading.dismiss(false);
    check(intro && world.requestTutorial(*intro), "intro dismiss");
    until([&] { return !world.reading.waiting(); }, "intro dismiss reply");
    command("recommended", [&] { return h.center; });
    controls.crop = 0;
    controls.pointX = center.at("x").get<float>() - 6;
    controls.pointZ = center.at("z").get<float>() - 6;
    command("plant",
            [&] { return h.hiring && world.reading.view() && world.reading.view()->id == "basic.hiring"; });
    check(world.reading.view()->language == (en ? "en" : "es") && !world.reading.view()->text.empty(),
          "hiring text/language");
    // WorldView suppresses the panel while the mandatory hiring modal is open,
    // but passes hiring=true to narrator.sync; no subtitle visibility is asserted.
    check(controls.bloqueaReloj(), "expected hiring modal");
    auto old = observe(en ? "EN_04" : "ES_04");
    check(old.generation > 0, "hiring voice generation");
    SDL_Delay(250); // deliberately omit presentation frames, not SDL audio.
    auto oldAfter = voice.poll();
    check(oldAfter.generation == old.generation && oldAfter.playedSeconds > old.playedSeconds + .03,
          "hiring voice changed during skipped frames");
    narrator.manualAdvance(world.reading);
    check(voice.poll().status == TutorialVoice::Status::idle, "outgoing voice not interrupted");
    controls.crew = {1, 0, 0, 1};
    command("hire", [&] {
        return !h.hiring && game.workers == 2 && world.reading.view() &&
               world.reading.view()->id == "basic.work";
    });
    check(world.reading.view()->language == (en ? "en" : "es") && !world.reading.view()->text.empty(),
          "work subtitle missing");
    // Exercise the real wrapping model; no GPU or claim about pixels.
    panel.resize(1280, 720);
    SDL_Event sync{};
    sync.type = SDL_EVENT_MOUSE_MOTION;
    panel.event(sync);
    check(panel.pageCount() > 0 && !panel.pages().empty() && !panel.pages().front().empty(),
          "work subtitle pages missing");
    auto next = observe(en ? "EN_05" : "ES_05");
    check(next.generation != old.generation && !world.reading.voiceEnded(old.generation),
          "stale completion accepted");
    SDL_Delay(250);
    auto after = voice.poll();
    check(after.generation == next.generation && after.playedSeconds > next.playedSeconds + .03,
          "work voice restarted or regressed");
    for (int i = 0; i < 20; i++) {
        pump();
        check(!narrator.sync(world.reading, true, true, true, 1.f), "unexpected duplicate completion");
        check(voice.poll().generation == next.generation, "work replayed");
        SDL_Delay(2);
    }
    check(world.reading.view() && world.reading.view()->id == "basic.work" && !world.reading.waiting(),
          "work reading lost");
    narrator.close();
    check(voice.poll().status == TutorialVoice::Status::idle, "voice after close");
    world.close();
    const auto end = SDL_GetTicks() + 15000;
    while (!world.collectRetired()) {
        check(SDL_GetTicks() < end, "retirement timeout");
        SDL_Delay(2);
    }
    world.shutdown();
    std::cout << "PASS lang=" << (en ? "en" : "es") << " hiring=" << old.voiceId << " work=" << next.voiceId
              << " workPages=" << panel.pageCount() << std::endl;
}
int main(int argc, char **argv) {
    SDL_SetMainReady();
    SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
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
        check(tmp && *tmp && argc == 2, "private temp and tutorial asset path required");
        for (bool en : {false, true}) {
            auto path = std::filesystem::u8path(tmp) / (std::string("hiring-voice-") + (en ? "en-" : "es-") +
                                                        std::to_string(std::random_device{}()));
            check(std::filesystem::create_directory(path), "create private profile");
            exercise(path, std::filesystem::u8path(argv[1]), en);
        }
    } catch (const std::exception &e) {
        std::cerr << "FAIL " << e.what() << std::endl;
        code = 1;
    }
    SDL_Quit();
    return code;
}
