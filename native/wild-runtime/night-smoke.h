#pragma once
#include "world-view.h"

// Opt-in full application test. Read only the published HUD and campaign.
// All inputs use normal WorldView controls. No simulation delta is injected.
struct NightSmoke {
    enum class Result { pending, failed, passed };
    bool playSent = false;
    int startDay = 0, nights = 0;
    unsigned frames = 0, updates = 0;
    double initial = 0, latest = 0;

    Result afterDraw(WorldView &view, int w, int h) {
        const auto &hud = view.controls.live;
        const auto &game = view.card.game;
        if (!view.active || !hud.available || hud.outcome)
            return Result::failed;
        if (view.reveal.moving() || hud.busy)
            return Result::pending;

        const auto key = [&](SDL_Keycode code) {
            SDL_Event input{};
            input.type = SDL_EVENT_KEY_DOWN;
            input.key.down = true;
            input.key.key = code;
            view.event(input, w, h);
        };
        if (!hud.active) {
            if (!playSent) {
                playSent = true;
                key(SDLK_G);
            }
            return Result::pending;
        }
        if (!startDay) {
            if (!hud.raid || hud.hiring || hud.paused)
                return Result::failed;
            startDay = game.day;
            nights = game.nights;
            initial = latest = game.time;
            if (hud.speed == 1) key(SDLK_X);
            if (hud.speed == 2) key(SDLK_X);
            if (hud.speed != 5)
                return Result::failed;
            std::printf("NIGHT_BEGIN ns=%llu day=%d time=%.6f speed=%d size=%dx%d\n",
                        static_cast<unsigned long long>(SDL_GetTicksNS()), startDay, initial, hud.speed, w, h);
            std::fflush(stdout);
            return Result::pending;
        }
        ++frames;
        if (game.day == startDay && game.time > latest) {
            latest = game.time;
            ++updates;
        }
        if (!hud.hiring)
            return Result::pending;
        if (!updates || hud.raid || game.day - startDay != 1 || game.nights - nights != 1)
            return Result::failed;
        std::printf("NIGHT_END ns=%llu day=%d nights=%d time=%.6f frames=%u updates=%u\n",
                    static_cast<unsigned long long>(SDL_GetTicksNS()), game.day, game.nights, game.time,
                    frames, updates);
        return Result::passed;
    }
};
