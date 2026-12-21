#include "tutorial-test-temp.h"
#include "tutorial-narrator.h"
#include <SDL3/SDL.h>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <thread>
void check(bool v, const char *why) {
    if (!v)
        throw std::runtime_error(why);
}
void wav(const std::filesystem::path &path) {
    std::ofstream f(path, std::ios::binary);
    auto w16 = [&](unsigned v) {
        f.put(char(v));
        f.put(char(v >> 8));
    };
    auto w32 = [&](unsigned v) {
        w16(v);
        w16(v >> 16);
    };
    const unsigned n = 4800;
    f.write("RIFF", 4);
    w32(36 + n);
    f.write("WAVEfmt ", 8);
    w32(16);
    w16(1);
    w16(1);
    w32(24000);
    w32(48000);
    w16(2);
    w16(16);
    f.write("data", 4);
    w32(n);
    for (unsigned i = 0; i < n; i++)
        f.put(0);
}
int main() {
    TutorialTemp temp;
    try {
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        const auto &dir = temp.path;
        std::filesystem::create_directories(dir);
        wav(dir / "short.wav");
        {
            std::ofstream f(dir / "index.json");
            f << R"({"version":1,"complete":true,"records":[{"id":"basic.hiring","variant":"default","language":"es","path":"short.wav"},{"id":"basic.work","variant":"default","language":"en","path":"short.wav"}]})";
        }
        {
            TutorialVoice voice(dir);
            TutorialPresentation state;
            TutorialNarrator narrator(voice);
            state.apply(TutorialView{"basic.hiring", "default", "es", "Contrata", true});
            narrator.sync(state, true, true, true, 1);
            auto ticket = state.dismiss(false);
            check(ticket.has_value(), "missing pending ticket");
            narrator.manualAdvance(state);
            for (int i = 0; i < 5; i++) {
                check(!narrator.sync(state, true, true, true, 1), "manual completion");
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
            }
            check(voice.poll().status == TutorialVoice::Status::idle, "manual did not stop pending voice");
            check(state.waiting(), "manual changed authority ticket");
            check(state.resolved(ticket->ticket), "resolve failed");
            check(!narrator.sync(state, true, true, true, 1), "restarted rejected reading");
            state.apply(TutorialView{"basic.work", "default", "en", "Work", true});
            narrator.sync(state, true, false, true, 1);
            check(!narrator.sync(state, true, false, true, 1), "finished while unfocused");
            narrator.sync(state, true, true, true, 1);
            std::optional<TutorialVoiceFinished> ended;
            for (int i = 0; i < 250 && !ended; i++) {
                ended = narrator.sync(state, true, true, true, 1);
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
            }
            check(ended.has_value(), "natural completion timeout");
            check(ended->id == "basic.work" && ended->language == "en" && ended->generation != 0,
                  "wrong completion identity");
            check(!narrator.sync(state, true, true, true, 1), "duplicate completion");
            state.apply(std::nullopt);
            narrator.sync(state, true, true, true, 1);
            narrator.close();
            check(!narrator.sync(state, true, true, true, 1), "closed narrator resumed");
        }
        SDL_Quit();
        std::cout << "tutorial narrator dummy integration passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
