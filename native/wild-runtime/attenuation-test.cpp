#define SDL_MAIN_HANDLED
#include <SDL3/SDL_main.h>
#include "water-sound.h"
#include <SDL3/SDL.h>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>
void check(bool v, const char *s) {
    if (!v)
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
bool gainMatches(float a, float b) { return std::abs(a - b) < .0001f; }
int main() {
    try {
        SDL_SetMainReady();
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            WaterSound p([](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &out) {
                s = {SDL_AUDIO_S16, 1, 44100};
                out.assign(44100 * 2, 0);
                return true;
            });
            p.open(.5f);
            size_t can = 0, soil = 0;
            for (int distance : {0, 24, 48}) {
                float attenuation = WaterSound::attenuation(distance, 0, 0, 0);
                float expected = distance == 0 ? 1 : distance == 24 ? .5f : .2f;
                check(gainMatches(attenuation, expected), "distance factor");
                check(p.play("can-start", "w", "t", "p", attenuation), "start");
                check(wait([&] { return p.stats().canStarted > can; }), "can voice");
                can = p.stats().canStarted;
                check(gainMatches(p.stats().lastCanGain, .5f * .35f * expected), "can gain");
                check(p.play("soil", "w", "t", "p", attenuation), "soil");
                check(wait([&] { return p.stats().soilStarted > soil; }), "soil voice");
                soil = p.stats().soilStarted;
                check(gainMatches(p.stats().lastSoilGain, .5f * .16f * expected), "soil gain");
                check(!p.play("soil", "w", "t", "p", attenuation), "duplicate soil");
                if (distance == 48) {
                    p.suspend(true);
                    check(wait([&] { return p.stats().voices == 0; }), "suspend");
                    p.suspend(false);
                    check(wait([&] { return p.stats().canStarted > can; }), "resume");
                    can = p.stats().canStarted;
                    check(gainMatches(p.stats().lastCanGain, .5f * .35f * .2f), "resume attenuation");
                    check(!p.play("soil", "w", "t", "p", attenuation), "soil repeated on resume");
                }
                check(p.play("can-stop", "w", "t", "p"), "stop");
                check(wait([&] { return p.stats().voices == 0; }), "release");
            }
            check(!p.play("can-start", "w", "t", "p", std::numeric_limits<float>::quiet_NaN()), "nonfinite");
            p.shutdown();
        }
        SDL_Quit();
        std::cout << "distances 0/24/48, SDL gains, soil, pause and single attenuation OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
