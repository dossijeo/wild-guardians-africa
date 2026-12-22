#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "tutorial-effects-consumer.h"
#include "tutorial-narrator.h"
#include <iostream>
#include <stdexcept>
using Q = ResponseEffects;
using J = nlohmann::json;
using C = TutorialEffectsConsumer;
void check(bool v, const char *why) {
    if (!v)
        throw std::runtime_error(why);
}
TutorialVoice::Observation awaitVoice(TutorialVoice &voice, TutorialNarrator &narrator,
                                      TutorialPresentation &reading, const char *id) {
    for (int i = 0; i < 1000; i++) {
        check(!narrator.sync(reading, true, true, true, 1), "unexpected completion");
        auto o = voice.poll();
        if (o.status == TutorialVoice::Status::unavailable)
            throw std::runtime_error(o.error);
        if (o.status == TutorialVoice::Status::playing && o.voiceId == id)
            return o;
        SDL_Delay(2);
    }
    throw std::runtime_error("voice load timeout");
}
J presentation(const char *id, const char *text) {
    return {{"id", id}, {"variant", nullptr}, {"text", text}, {"reading", true}};
}
void run(const std::filesystem::path &dir, bool manual) {
    Q q(8, 65536);
    check(q.begin(manual ? 8 : 7), "queue start");
    const auto session = manual ? 8u : 7u;
    TutorialPresentation reading;
    TutorialFlow flow;
    C consumer(session, "es", reading, flow);
    TutorialVoice voice(dir);
    TutorialNarrator narrator(voice);
    auto persist = [](std::uint64_t, std::uint64_t, const std::vector<std::string> &) { return true; };
    auto hiring = presentation("basic.hiring", "Contrata"), work = presentation("basic.work", "Trabajan");
    J first = {{"hiring", true},
               {"tutorial",
                {{"presentation", work},
                 {"hiringNarration", hiring},
                 {"profileRecords", J::array()},
                 {"value", nullptr}}}};
    check(q.submit(session, 1, "plant", "plant", first) == Q::Status::accepted, "plant reply");
    auto b = q.take();
    check(b && consumer.apply(*b, persist) == C::Status::applied && q.ack(session, 1), "hiring projection");
    check(reading.view() && reading.view()->id == "basic.hiring", "wrong hiring");
    const auto old = awaitVoice(voice, narrator, reading, "ES_04");
    check(old.generation > 0 && old.language == "es", "old identity");
    if (manual) {
        narrator.manualAdvance(reading);
        check(voice.poll().status == TutorialVoice::Status::idle, "manual cancellation");
        J same = {{"hiring", true},
                  {"tutorial",
                   {{"presentation", work},
                    {"hiringNarration", hiring},
                    {"profileRecords", J::array()},
                    {"value", nullptr}}}};
        check(q.submit(session, 2, "hire-rejected", "hire", same) == Q::Status::accepted, "reject reply");
        b = q.take();
        check(b && consumer.apply(*b, persist) == C::Status::applied && q.ack(session, 2),
              "reject projection");
        for (int i = 0; i < 8; i++) {
            check(!narrator.sync(reading, true, true, true, 1), "cancel completion");
            check(voice.poll().status == TutorialVoice::Status::idle, "hiring restarted");
            SDL_Delay(2);
        }
    }
    const auto next = manual ? 3u : 2u;
    J second = {{"hiring", false},
                {"tutorial",
                 {{"presentation", work},
                  {"hiringNarration", nullptr},
                  {"profileRecords", J::array()},
                  {"value", nullptr}}}};
    check(q.submit(session, next, "hire", "hire", second) == Q::Status::accepted, "hire reply");
    b = q.take();
    check(b && consumer.apply(*b, persist) == C::Status::applied && q.ack(session, next), "work projection");
    check(reading.view() && reading.view()->id == "basic.work", "wrong work");
    const auto fresh = awaitVoice(voice, narrator, reading, "ES_05");
    check(fresh.generation != old.generation && !reading.voiceEnded(old.generation),
          "old completion accepted");
    J refresh = {{"hiring", false},
                 {"tutorial",
                  {{"presentation", work},
                   {"hiringNarration", nullptr},
                   {"profileRecords", J::array()},
                   {"value", nullptr}}}};
    check(q.submit(session, next + 1, "refresh", "tutorialPresent", refresh) == Q::Status::accepted,
          "refresh reply");
    b = q.take();
    check(b && consumer.apply(*b, persist) == C::Status::applied && q.ack(session, next + 1), "refresh");
    auto again = awaitVoice(voice, narrator, reading, "ES_05");
    check(again.generation == fresh.generation, "work replayed");
    check(q.finish(session, next + 2, "close", "done") == Q::Status::accepted, "close submit");
    b = q.take();
    check(b && consumer.apply(*b, persist) == C::Status::applied && q.ack(session, next + 2), "close apply");
    check(!reading.view(), "reading remains");
    narrator.sync(reading, true, true, true, 1);
    check(voice.poll().status == TutorialVoice::Status::idle, "voice remains after close");
    narrator.close();
}
int main(int argc, char **argv) {
    SDL_SetMainReady();
    try {
        check(argc == 2, "tutorial directory");
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        run(argv[1], false);
        run(argv[1], true);
        SDL_Quit();
        std::cout << "real ES_04 -> ES_05: automatic replacement, manual cancel/reject and close OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
