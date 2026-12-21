#include "defense-sound.h"
#include <SDL3/SDL.h>
#include <cstdio>

int main() {
    if (!SDL_Init(SDL_INIT_AUDIO))
        return 1;
    bool ok = true;
    {
        DefenseSound player;
        for (const char *id : {"ui_buy", "farm_crop_to_crate", "eco_crop_sold", "farm_crate_move", "ui_click"}) {
            player.open(0);
            ok &= !player.play(id);
            player.open(1);
            player.suspend(true);
            ok &= !player.play(id);
            player.suspend(false);
            if (!player.play(id)) {
                std::fprintf(stderr, "Could not queue %s: %s\n", id, SDL_GetError());
                ok = false;
            }
            ok &= !player.play(id);
            player.close();
            ok &= !player.play(id);
        }
    }
    SDL_Quit();
    return ok ? 0 : 1;
}
