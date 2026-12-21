#include "defense-sound.h"
#include <SDL3/SDL.h>
#include <stdexcept>
#include <condition_variable>
#include <mutex>
#include <chrono>
#include <iostream>
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
int main() {
    try {
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            DefenseSound p([](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &b) {
                s = {SDL_AUDIO_S16, 1, 44100};
                b.assign(44100 * 2 * 3, 0);
                return true;
            });
            p.open(1);
            for (const char *x : {"ui_buy", "farm_crop_to_crate", "eco_crop_sold", "farm_crate_move"})
                check(p.play(x), "admit low");
            auto deadline = SDL_GetTicks() + 1000;
            while (p.stats().played < 4 && SDL_GetTicks() < deadline) {
                p.pump();
                SDL_Delay(2);
            }
            check(p.stats().played == 4, "four voices");
            check(p.play("npc_fall"), "admit fall");
            check(p.play("game_farmer_hurt"), "admit alert");
            deadline = SDL_GetTicks() + 1000;
            while (p.stats().played < 6 && SDL_GetTicks() < deadline) {
                p.pump();
                SDL_Delay(2);
            }
            auto stats = p.stats();
            check(stats.played == 6, "priority lost");
            check(stats.recent[4] == "npc_fall" && stats.recent[5] == "game_farmer_hurt", "priority order");
            check(!p.play("game_farmer_hurt"), "duplicate alert");
            p.close();
            p.shutdown();
        }
        {
            std::mutex m;
            std::condition_variable cv;
            bool entered = false, release = false;
            DefenseSound p([&](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &b) {
                std::unique_lock<std::mutex> l(m);
                entered = true;
                cv.notify_all();
                if (!cv.wait_for(l, std::chrono::seconds(3), [&] { return release; }))
                    return false;
                s = {SDL_AUDIO_S16, 1, 44100};
                b.assign(4410, 0);
                return true;
            });
            p.open(1);
            const char *ids[] = {"ui_buy",         "farm_crop_to_crate",
                                 "eco_crop_sold",  "farm_crate_move",
                                 "ui_click",       "npc_hit",
                                 "build_place",    "build_wood",
                                 "build_stone",    "build_adobe",
                                 "build_repair",   "wall_hit_thorns",
                                 "wall_hit_wood",  "wall_hit_stone",
                                 "wall_hit_adobe", "wall_hit_reinforced_adobe"};
            for (auto id : ids)
                check(p.play(id), "fill queue");
            {
                std::unique_lock<std::mutex> l(m);
                check(cv.wait_for(l, std::chrono::seconds(2), [&] { return entered; }), "reader gate");
            }
            check(p.stats().queued == 16, "queue not full");
            check(p.play("game_farmer_hurt"), "alert queue priority");
            check(p.stats().queued == 16, "queue exceeds bound");
            // Expired requests must also release their slots in the reader queue.
            SDL_Delay(550);
            p.pump();
            check(p.stats().expired == 16 && p.stats().queued == 0, "expired queue retained");
            check(p.play("game_farmer_hurt"), "expired work blocked fresh alert");
            {
                std::lock_guard<std::mutex> l(m);
                release = true;
            }
            cv.notify_all();
            const auto deadline = SDL_GetTicks() + 1000;
            while (!p.stats().played && SDL_GetTicks() < deadline) {
                p.pump();
                SDL_Delay(2);
            }
            check(p.stats().recent == std::vector<std::string>{"game_farmer_hurt"}, "stale cue replay");
            p.close();
            p.shutdown();
        }
        SDL_Quit();
        std::cout << "four-voice saturation: fall and alert delivered in order\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
