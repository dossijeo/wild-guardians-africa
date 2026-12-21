#include "tutorial-voice.h"
#include <SDL3/SDL.h>
#include <iostream>
#include <stdexcept>
static void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
static TutorialVoice::Observation loaded(TutorialVoice &voice) {
    for (int i = 0; i < 200; ++i) {
        auto s = voice.poll();
        if (s.status != TutorialVoice::Status::loading)
            return s;
        SDL_Delay(5);
    }
    throw std::runtime_error("load timeout");
}
int main(int argc, char **argv) {
    try {
        check(argc == 2, "directory");
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            TutorialVoice voice(std::filesystem::u8path(argv[1]));
            voice.suspend(true);
            voice.start("basic.introduction", "", "es", 1);
            auto loading = voice.poll();
            check(loading.generation == 1 && loading.language == "es" && loading.playedSeconds == 0,
                  "load zero");
            auto es = loaded(voice);
            check(es.status == TutorialVoice::Status::playing && es.voiceId == "ES_01" &&
                      es.language == "es" && es.playedSeconds == 0,
                  "ES paused");
            SDL_Delay(80);
            check(voice.poll().playedSeconds == 0, "no suspended advance");
            voice.suspend(false);
            SDL_Delay(100);
            auto played = voice.poll();
            check(played.playedSeconds >= .04 && played.playedSeconds < 10, "progress after resume");
            voice.suspend(true);
            auto frozen = voice.poll().playedSeconds;
            SDL_Delay(80);
            check(voice.poll().playedSeconds == frozen, "pause freezes");
            voice.suspend(false);
            SDL_Delay(80);
            check(voice.poll().playedSeconds > frozen + .03, "resume continues");
            voice.suspend(true);
            voice.start("basic.introduction", "", "en", 2);
            auto next = voice.poll();
            check(next.generation == 2 && next.language == "en" && next.playedSeconds == 0, "change resets");
            auto en = loaded(voice);
            check(en.status == TutorialVoice::Status::playing && en.voiceId == "EN_01" &&
                      en.language == "en" && en.playedSeconds == 0,
                  "EN identity");
            voice.suspend(false);
            SDL_Delay(60);
            check(voice.poll().playedSeconds > .02, "EN plays");
            voice.interrupt();
            auto idle = voice.poll();
            check(idle.status == TutorialVoice::Status::idle && idle.voiceId.empty() &&
                      idle.language.empty() && idle.playedSeconds == 0,
                  "interrupt clears");
            voice.start("basic.introduction", "", "en", 2);
            check(voice.poll().status == TutorialVoice::Status::idle, "same generation does not restart");
            voice.start("missing.id", "", "es", 3);
            auto missing = loaded(voice);
            check(missing.status == TutorialVoice::Status::unavailable && missing.playedSeconds == 0,
                  "missing no clock");
        }
        SDL_Quit();
        std::cout << "voice observation dummy checks passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
