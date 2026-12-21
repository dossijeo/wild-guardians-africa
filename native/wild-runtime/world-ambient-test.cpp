#include "world-ambient.h"
#include <SDL3/SDL.h>
#include <cmath>
#include <iostream>
#include <stdexcept>
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
bool nearGain(float a, float b) { return std::abs(a - b) < .002f; }
int main() {
    try {
        check(SDL_Init(SDL_INIT_AUDIO), "Audio init");
        {
            WorldAmbient a;
            const auto root = std::filesystem::u8path(SDL_GetBasePath());
            for (int biome : {1, 2, 4, 0, 3, 5}) {
                a.open(biome, root);
                const bool water = biome == 1 || biome == 2 || biome == 4;
                check(a.activeLayers() == (water ? 5u : 4u), "Missing PCM layer");
                check(!a.suppliedSignal(), "Initial stream must be paused");
                WorldAmbientState s;
                s.shore = 12;
                a.update(s, 1, 1);
                auto x = a.levels();
                check(nearGain(x[0], .35f) && nearGain(x[1], .22f) && x[2] == 0 && x[3] == 0, "Day");
                check(nearGain(x[4], biome == 1 || biome == 4 ? .15f : 0) &&
                          nearGain(x[5], biome == 2 ? .15f : 0),
                      "Shore");
                a.suspend(false);
                for (int i = 0; i < 100 && !a.suppliedSignal(); i++)
                    SDL_Delay(10);
                check(a.suppliedSignal(), "Mixer never supplied nonzero PCM");
                s.time = 300;
                s.shore = 0;
                a.update(s, .02f, 1);
                x = a.levels();
                check(x[1] > 0 && x[2] > 0, "No crossfade");
                a.update(s, 1, 1);
                x = a.levels();
                check(nearGain(x[1], 0) && nearGain(x[2], .22f) && nearGain(x[3], .20f), "Night");
                check(nearGain(x[4] + x[5], water ? .30f : 0), "Water inside");
                s.paused = true;
                a.update(s, 1, .5f);
                x = a.levels();
                check(nearGain(x[0], .35f * .125f), "Pause/gain");
                a.suspend(true);
                a.suspend(false);
                s.shore = -1;
                a.update(s, 1, .5f);
                x = a.levels();
                check(nearGain(x[4] + x[5], 0), "Unknown shore");
                a.update(s, .01f, 0);
                check(a.levels()[0] == 0, "Mute");
                a.update(s, 1, 1);
                check(a.levels()[0] > 0, "Unmute");
                s.finished = true;
                a.update(s, 1, 1);
                for (float v : a.levels())
                    check(nearGain(v, 0), "Finished");
                a.close();
                check(!a.activeLayers(), "Close");
                a.close();
            }
            a.open(1, root / "missing");
            check(a.activeLayers() == 0, "Missing assets should be silent");
        }
        SDL_Quit();
        std::cout << "Ambient playback OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
