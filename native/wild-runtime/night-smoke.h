#pragma once
#include "world-view.h"

// Opt-in full application test. Read only the published HUD and campaign.
// All inputs use normal WorldView controls. No simulation delta is injected.
struct NightSmoke {
    enum class Result { pending, failed, passed, reload };
    bool playSent = false;
#ifdef WILD_CPP_HOST
    bool requestedSave = false, reopened = false;
#endif
    int startDay = 0, nights = 0;
    unsigned frames = 0, updates = 0;
    double initial = 0, latest = 0;
    Uint64 lastProgressNs = 0;

    Result afterDraw(WorldView &view, int w, int h) {
        const auto &hud = view.controls.live;
        const auto &game = view.card.game;
        if (!view.active || !hud.available || hud.outcome)
            return Result::failed;
        const auto now = SDL_GetTicksNS();
        if (!lastProgressNs)
            lastProgressNs = now;
        // Observe confirmed progress and dawn even while the next authority
        // request is in flight. Busy only prevents sending new UI input.
        if (startDay) {
            ++frames;
            if (game.day == startDay && game.time > latest) {
                latest = game.time;
                ++updates;
                lastProgressNs = now;
            }
            if (hud.hiring) {
                if (!updates || hud.raid || game.day - startDay != 1 || game.nights - nights != 1)
                    return Result::failed;
                std::printf("NIGHT_END ns=%llu day=%d nights=%d time=%.6f frames=%u updates=%u\n",
                            static_cast<unsigned long long>(now), game.day, game.nights, game.time, frames,
                            updates);
                return Result::passed;
            }
        }
        if (now >= lastProgressNs && now - lastProgressNs > 45000000000ULL) {
            const auto &reading = view.live.reading.view();
            std::fprintf(stderr,
                         "NIGHT_STALLED day=%d time=%.6f active=%d busy=%d paused=%d authorityPaused=%d "
                         "raid=%d hiring=%d tutorial=%s visible=%d\n",
                         game.day, game.time, int(hud.active), int(hud.busy), int(hud.paused),
                         int(view.live.sessionPaused()), int(hud.raid), int(hud.hiring),
                         reading ? reading->id.c_str() : "none", int(view.showReading()));
            return Result::failed;
        }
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
#ifdef WILD_CPP_HOST
        // Exercise the real save command and profile publication during a live raid.
        if (!requestedSave) {
            if (!hud.raid || hud.paused || hud.hiring) return Result::failed;
            requestedSave = true;
            key(SDLK_S);
            return Result::pending;
        }
        if (!reopened) {
            if (!hud.saveConfirmation) return Result::failed;
            reopened = true;
            playSent = false;
            lastProgressNs = 0;
            return Result::reload;
        }
#endif
        if (!startDay) {
            if (!hud.raid || hud.hiring || hud.paused)
                return Result::failed;
            startDay = game.day;
            nights = game.nights;
            initial = latest = game.time;
            lastProgressNs = now;
            if (hud.speed == 1)
                key(SDLK_X);
            if (hud.speed == 2)
                key(SDLK_X);
            if (hud.speed != 5)
                return Result::failed;
            std::printf("NIGHT_BEGIN ns=%llu day=%d time=%.6f speed=%d size=%dx%d\n",
                        static_cast<unsigned long long>(SDL_GetTicksNS()), startDay, initial, hud.speed, w,
                        h);
            std::fflush(stdout);
            return Result::pending;
        }
        return Result::pending;
    }
};
