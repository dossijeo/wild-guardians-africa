#include "tutorial-voice.h"
#include <SDL3/SDL.h>
#include <chrono>
#include <iostream>
#include <stdexcept>
#include <thread>
void check(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}
TutorialVoice::Observation awaitLoaded(TutorialVoice &voice) {
    for (int i = 0; i < 200; i++) {
        auto value = voice.poll();
        if (value.status != TutorialVoice::Status::loading)
            return value;
        std::this_thread::sleep_for(std::chrono::milliseconds(10));
    }
    throw std::runtime_error("load timeout");
}
int main(int argc, char **argv) {
    try {
        if (argc != 2)
            throw std::runtime_error("Expected tutorial directory");
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        for (int i = 0; i < 64; i++) {
            TutorialVoice early(argv[1]);
            early.start("basic.introduction", "", "en", 1);
        }
        {
            TutorialVoice voice(argv[1]);
            voice.volume(.5f);
            voice.suspend(true);
            voice.start("basic.introduction", "", "es", 1);
            auto a = awaitLoaded(voice);
            check(a.status == TutorialVoice::Status::playing, "expected paused stream");
            voice.start("basic.introduction", "default", "es", 1);
            check(voice.poll().status == TutorialVoice::Status::playing, "same generation restarted");
            voice.suspend(false);
            check(voice.poll().status == TutorialVoice::Status::playing, "unexpected immediate end");
            voice.interrupt();
            check(voice.poll().status == TutorialVoice::Status::idle, "interrupt produced completion");
            voice.start("basic.introduction", "", "es", 1);
            check(voice.poll().status == TutorialVoice::Status::idle, "interrupted generation restarted");
            voice.start("missing.id", "", "en", 2);
            auto missing = awaitLoaded(voice);
            check(missing.status == TutorialVoice::Status::unavailable && !missing.error.empty(),
                  "missing clip not reported");
            voice.start("missing.id", "", "en", 3);
            voice.start("basic.introduction", "", "en", 4);
            auto latest = awaitLoaded(voice);
            check(latest.generation == 4 && latest.status == TutorialVoice::Status::playing,
                  "stale load overwrote latest");
            voice.suspend(true);
            check(voice.poll().status == TutorialVoice::Status::playing, "suspension ended voice");
            voice.interrupt();
            {
                voice.start("reminder.shield", "", "en", 5);
                check(awaitLoaded(voice).status == TutorialVoice::Status::playing, "natural end start");
                SDL_Delay(80);
                check(voice.poll().status == TutorialVoice::Status::playing, "suspended end");
                voice.suspend(false);
                const auto start = SDL_GetTicks();
                while (voice.poll().status == TutorialVoice::Status::playing &&
                       SDL_GetTicks() - start < 18000)
                    SDL_Delay(20);
                const auto final = voice.poll();
                check(final.status == TutorialVoice::Status::ended && final.generation == 5 &&
                          SDL_GetTicks() - start > 7000,
                      "natural completion");
            }
        }
        SDL_Quit();
        std::cout << "tutorial voice dummy checks passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
