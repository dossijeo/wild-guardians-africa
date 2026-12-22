#define SDL_MAIN_HANDLED
#include "session-sound.h"
#include "audio-effects-consumer.h"
#include <SDL3/SDL.h>
#include <cmath>
#include <iostream>
#include <stdexcept>
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
template <class F> bool wait(F f) {
    for (int i = 0; i < 500; i++) {
        if (f())
            return true;
        SDL_Delay(2);
    }
    return f();
}
bool nearValue(float a, float b) { return std::abs(a - b) < .0001f; }
int main() {
    try {
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            auto loader = [](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &out) {
                s = {SDL_AUDIO_S16, 1, 44100};
                out.assign(44100 * 2, 0);
                return true;
            };
            DefenseSound effects(loader);
            std::optional<WaterSound> water;
            SessionSound sink(effects, water);
            sink.open(.5f);
            check(!water && !sink.fieldReady(), "not lazy");
            sink.cue("ui_buy");
            check(wait([&] {
                      sink.pump();
                      return effects.stats().played == 1;
                  }),
                  "cue");
            sink.field("soil", "w", "t", "p", .5f);
            check(!water && !sink.fieldReady(), "orphan opened");
            sink.field("can-start", "w", "t", "p", .5f);
            check(water && sink.fieldReady(), "lazy start");
            check(wait([&] { return water->stats().active == 1; }), "water identity");
            sink.field("can-stop", "w", "t", "p", 1);
            check(wait([&] { return water->stats().active == 0; }), "water stop");
            auto *original = &*water;
            sink.close();
            sink.close();
            check(!sink.fieldReady(), "field still open");
            sink.open(.5f);
            sink.field("can-start", "w", "fresh", "p", 1);
            check(sink.fieldReady() && &*water == original, "resource not reused");
            check(wait([&] { return water->stats().active == 1; }), "reopen");
            sink.close();
        }
        {
            auto loader = [](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &out) {
                s = {SDL_AUDIO_S16, 1, 44100};
                out.assign(44100 * 2, 0);
                return true;
            };
            DefenseSound effects(loader);
            std::optional<WaterSound> water;
            water.emplace(loader);
            SessionSound sink(effects, water);
            sink.open(.5f);
            AudioEffectsConsumer consumer(3);
            using J = nlohmann::json;
            auto e = [](const char *kind) {
                return J{{"kind", kind}, {"workerId", "w"}, {"taskId", "t"}, {"targetId", "p"},
                         {"x", 24},      {"z", 0},          {"gain", .35}};
            };
            ResponseEffects::Batch b{3,
                                     "1",
                                     "advance",
                                     1,
                                     J::array({{{"type", "cue"}, {"value", "ui_buy"}},
                                               {{"type", "sowAudio"}, {"value", e("plant-start")}},
                                               {{"type", "sowAudio"}, {"value", e("farm_sow")}}}),
                                     0};
            check(consumer.apply(b, 0, 0, sink).status == AudioEffectsConsumer::Status::applied, "consumer");
            check(wait([&] {
                      sink.pump();
                      return effects.stats().played == 1 && water->stats().sowStarted == 1;
                  }),
                  "voices");
            check(nearValue(water->stats().lastSowGain, .5f * .35f * .5f),
                  "factor multiplied more than once");
            check(consumer.apply(b, 0, 0, sink).status == AudioEffectsConsumer::Status::duplicate,
                  "duplicate");
            check(water->stats().sowStarted == 1, "replayed");
            sink.suspend(true);
            check(wait([&] { return water->stats().voices == 0; }), "suspend");
            sink.fieldPause(true);
            sink.suspend(false);
            check(water->stats().voices == 0, "resume under field pause");
            sink.fieldPause(false);
            sink.open(0);
            sink.field("plant-stop", "w", "t", "p", 1);
            check(wait([&] { return water->stats().active == 0; }), "stop while muted");
            ResponseEffects::Batch end{
                3, "2", "sessionClose", 2, J::array({{{"type", "sessionClosed"}, {"value", "done"}}}), 0};
            check(consumer.apply(end, 0, 0, sink).status == AudioEffectsConsumer::Status::applied, "close");
            check(!sink.fieldReady(), "terminal close");
            sink.close();
            effects.shutdown();
            water.reset();
        }
        SDL_Quit();
        std::cout << "session sink: lazy/shared, cue, field gain, duplicate, pause and idempotent close OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
