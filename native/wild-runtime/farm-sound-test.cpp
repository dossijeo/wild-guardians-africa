#include "defense-sound.h"
#include <SDL3/SDL.h>
#include <cstdio>
int main() {
    if (!SDL_Init(SDL_INIT_AUDIO))
        return 1;
    bool ok = true;
    {
        DefenseSound p;
        for (const char *id : {"ui_buy", "farm_crop_to_crate", "eco_crop_sold", "farm_crate_move", "ui_click",
                               "npc_hit", "npc_fall", "beast_hit_character", "game_farmer_hurt"}) {
            p.open(0);
            ok &= !p.play(id);
            p.open(1);
            p.suspend(true);
            ok &= !p.play(id);
            p.suspend(false);
            auto before = p.stats().played;
            bool admitted = p.play(id);
            ok &= admitted;
            ok &= !p.play(id);
            const auto until = SDL_GetTicks() + 2000;
            while (SDL_GetTicks() < until && p.stats().played == before) {
                p.pump();
                SDL_Delay(5);
            }
            auto s = p.stats();
            bool delivered = s.played == before + 1;
            std::printf("%s admitted=%d delivered=%d cached=%zu expired=%zu\n", id, int(admitted),
                        int(delivered), s.cacheBytes, s.expired);
            ok &= delivered && s.cacheBytes > 0;
            p.close();
            ok &= !p.play(id);
        }
        p.shutdown();
    }
    SDL_Quit();
    return ok ? 0 : 1;
}
