#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "water-sound.h"
#include <chrono>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <stdexcept>
#include <thread>
#include <atomic>
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
template <class F> static bool wait(F f) {
    for (int i = 0; i < 500; i++) {
        if (f())
            return true;
        SDL_Delay(2);
    }
    return f();
}
int main() {
    try {
        SDL_SetMainReady();
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            for (int mode = 0; mode < 2; mode++) {
                std::mutex mu;
                std::condition_variable cv;
                bool entered = false, release = false;
                WaterSound a([&](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &out) {
                    std::unique_lock<std::mutex> l(mu);
                    entered = true;
                    cv.notify_all();
                    cv.wait_for(l, std::chrono::seconds(3), [&] { return release; });
                    s = {SDL_AUDIO_S16, 1, 44100};
                    out.assign(8820, 0);
                    return true;
                });
                a.open(1);
                check(a.play("contact-start", "w", "c", "crop") &&
                          a.play("farm_harvest_pick", "w", "c", "crop"),
                      "delayed contact");
                {
                    std::unique_lock<std::mutex> l(mu);
                    check(cv.wait_for(l, std::chrono::seconds(2), [&] { return entered; }),
                          "contact loader entered");
                }
                if (mode == 0)
                    SDL_Delay(300);
                else
                    check(a.play("contact-stop", "w", "c", "crop"), "stop loading contact");
                {
                    std::lock_guard<std::mutex> l(mu);
                    release = true;
                }
                cv.notify_all();
                if (mode == 0)
                    check(wait([&] { return a.stats().discarded > 0; }), "contact deadline");
                else
                    SDL_Delay(50);
                check(a.stats().harvestStarted == 0 && a.stats().voices == 0, "stale contact playback");
                a.shutdown();
            }
        }
        {
            WaterSound a;
            a.open(.5f);
            check(!a.play("farm_harvest_pick", "w", "c", "crop"), "orphan harvest");
            check(a.play("can-start", "w", "water", "crop"), "water start");
            check(a.play("plant-start", "w", "plant", "crop"), "plant start");
            check(a.play("contact-start", "w", "c", "crop"), "contact start");
            check(!a.play("contact-start", "w", "c", "crop"), "duplicate start");
            check(a.play("farm_harvest_pick", "w", "c", "crop", .5f) &&
                      !a.play("farm_harvest_pick", "w", "c", "crop", .5f),
                  "harvest dedup");
            check(wait([&] { return a.stats().harvestStarted == 1; }), "harvest playback");
            check(std::abs(a.stats().lastHarvestGain - .0875f) < .001f, "harvest gain");
            a.suspend(true);
            check(wait([&] { return a.stats().voices == 0; }), "contact pause");
            a.suspend(false);
            check(!a.play("farm_harvest_pick", "w", "c", "crop"), "harvest replay after pause");
            check(a.play("farm_plant_pull", "w", "c", "crop", .5f), "pull marker");
            check(wait([&] { return a.stats().pullStarted == 1; }), "pull playback");
            check(std::abs(a.stats().lastPullGain - .0875f) < .001f, "pull gain");
            check(a.play("eco_item_pickup", "w", "c", "crop", .5f), "pickup marker");
            check(wait([&] { return a.stats().pickupStarted == 1; }), "pickup playback");
            check(std::abs(a.stats().lastPickupGain - .0625f) < .001f, "pickup gain");
            check(!a.play("contact-stop", "w", "old", "crop"), "old contact stop");
            check(a.play("contact-stop", "w", "c", "crop"), "contact stop");
            check(wait([&] { return a.stats().active == 2 && a.stats().voices == 1; }),
                  "contact stop cancelled another family");
            check(a.play("plant-stop", "w", "plant", "crop") && a.play("can-stop", "w", "water", "crop"),
                  "independent stops");
            check(wait([&] { return a.stats().active == 0 && a.stats().voices == 0; }), "all stops");
            a.shutdown();
        }
        {
            WaterSound a;
            a.open(1);
            check(a.play("can-start", "same", "water-task", "plot", 1), "water start");
            check(wait([&] { return a.stats().canStarted == 1; }), "water before plant");
            check(a.play("plant-start", "same", "plant-task", "plot", 1), "plant start");
            check(a.play("farm_sow", "same", "plant-task", "plot", .5f), "sow marker");
            check(!a.play("farm_sow", "same", "plant-task", "plot", .5f), "sow duplicate");
            check(wait([&] { return a.stats().sowStarted == 1; }), "sow audio");
            check(std::abs(a.stats().lastSowGain - .175f) < .001f, "sow gain");
            check(a.play("farm_seeds_drop", "same", "plant-task", "plot", .5f), "seed marker");
            check(wait([&] { return a.stats().seedsStarted == 1; }), "seed audio");
            check(std::abs(a.stats().lastSeedsGain - .06f) < .001f, "seed gain");
            check(a.play("plant-stop", "same", "plant-task", "plot"), "plant stop");
            check(wait([&] { return a.stats().active == 1 && a.stats().voices == 1; }),
                  "plant stop cancelled water");
            check(a.play("plant-start", "same", "next-task", "plot"), "next plant");
            check(a.play("farm_sow", "same", "next-task", "plot"), "next sow");
            check(wait([&] { return a.stats().sowStarted == 2; }), "next sow audio");
            a.suspend(true);
            check(wait([&] { return a.stats().voices == 0; }), "pause voices");
            a.suspend(false);
            check(!a.play("farm_sow", "same", "next-task", "plot"), "pause replayed sow");
            check(a.play("farm_seeds_drop", "same", "next-task", "plot"), "later seed after pause");
            check(wait([&] { return a.stats().seedsStarted == 2; }), "later seed playback");
            check(!a.play("plant-stop", "same", "plant-task", "plot"), "old plant stop");
            check(a.play("plant-stop", "same", "next-task", "plot"), "new plant stop");
            check(a.play("can-stop", "same", "water-task", "plot"), "independent water stop");
            a.shutdown();
        }
        {
            WaterSound a;
            a.open(1);
            check(!a.play("soil", "w", "t", "p"), "orphan soil");
            check(a.play("can-start", "w", "t", "p") && !a.play("can-start", "w", "t", "p"), "start dedup");
            check(wait([&] { return a.stats().canStarted == 1; }), "can load/play");
            check(a.play("soil", "w", "t", "p") && !a.play("soil", "w", "t", "p"), "soil dedup");
            check(wait([&] { return a.stats().soilStarted == 1; }), "soil load/play");
            check(!a.play("can-stop", "w", "old", "p"), "stale stop");
            check(a.play("can-start", "w", "next", "p"), "replacement");
            check(wait([&] { return a.stats().canStarted == 2; }), "replacement playback");
            check(!a.play("can-stop", "w", "t", "p"), "old stop replacement");
            check(a.play("can-stop", "w", "next", "p"), "stop");
            check(wait([&] { return a.stats().active == 0 && a.stats().voices == 0; }), "voices not stopped");
            check(a.play("can-start", "w", "new", "p"), "start after stop");
            check(wait([&] { return a.stats().canStarted == 3; }), "third voice");
            a.suspend(true);
            check(!a.play("soil", "w", "new", "p"), "paused admission");
            check(wait([&] { return a.stats().voices == 0; }), "pause voices");
            a.suspend(false);
            check(!a.play("soil", "w", "new", "p"), "stale after pause");
            check(wait([&] { return a.stats().canStarted == 4 && a.stats().voices == 1; }),
                  "resume can without repeating contact");
            a.suspend(true);
            check(a.play("can-stop", "w", "new", "p"), "in-flight stop during pause");
            a.suspend(false);
            check(wait([&] { return a.stats().voices == 0 && a.stats().active == 0; }),
                  "resumed stale voice");
            a.shutdown();
        }
        {
            std::mutex mu;
            std::condition_variable cv;
            bool entered = false, release = false;
            WaterSound a([&](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &out) {
                std::unique_lock<std::mutex> l(mu);
                entered = true;
                cv.notify_all();
                cv.wait_for(l, std::chrono::seconds(3), [&] { return release; });
                s = {SDL_AUDIO_S16, 1, 44100};
                out.assign(8820, 0);
                return true;
            });
            a.open(1);
            check(a.play("can-start", "w", "t", "p"), "slow start");
            {
                std::unique_lock<std::mutex> l(mu);
                check(cv.wait_for(l, std::chrono::seconds(2), [&] { return entered; }), "loader not entered");
            }
            auto start = std::chrono::steady_clock::now();
            check(a.play("can-stop", "w", "t", "p"), "stop during load");
            a.suspend(true);
            a.shutdown();
            auto ms =
                std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
            check(ms < 100, "caller blocked on IO");
            a.open(1);
            {
                std::lock_guard<std::mutex> l(mu);
                release = true;
            }
            cv.notify_all();
            check(wait([&] { return a.stats().discarded > 0; }), "late load not discarded");
            SDL_Delay(30);
            check(a.stats().canStarted == 0 && a.stats().voices == 0, "stale playback");
            check(a.play("can-start", "w", "fresh", "p"), "reopen admission");
            check(wait([&] { return a.stats().canStarted == 1; }), "reopen playback");
            a.shutdown();
        }
        {
            std::mutex mu;
            std::condition_variable cv;
            bool entered = false, release = false;
            WaterSound a([&](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &out) {
                std::unique_lock<std::mutex> l(mu);
                entered = true;
                cv.notify_all();
                cv.wait_for(l, std::chrono::seconds(3), [&] { return release; });
                s = {SDL_AUDIO_S16, 1, 44100};
                out.assign(8820, 0);
                return true;
            });
            a.open(1);
            check(a.play("plant-start", "w", "t", "p") && a.play("farm_sow", "w", "t", "p"),
                  "late plant start");
            {
                std::unique_lock<std::mutex> l(mu);
                check(cv.wait_for(l, std::chrono::seconds(2), [&] { return entered; }), "plant load entered");
            }
            check(a.play("plant-stop", "w", "t", "p"), "plant stop while loading");
            {
                std::lock_guard<std::mutex> l(mu);
                release = true;
            }
            cv.notify_all();
            SDL_Delay(80);
            check(a.stats().sowStarted == 0 && a.stats().voices == 0, "stale plant playback");
            a.shutdown();
        }
        {
            std::atomic<int> loads{0};
            WaterSound a([&](const auto &, SDL_AudioSpec &s, std::vector<Uint8> &out) {
                s = {SDL_AUDIO_S16, 1, 44100};
                out.assign(3u * 1024 * 1024, 0);
                ++loads;
                return true;
            });
            a.open(1);
            check(a.play("can-start", "w", "water", "p"), "cache water");
            check(a.play("plant-start", "w", "plant", "p"), "cache plant");
            check(a.play("farm_sow", "w", "plant", "p") && a.play("farm_seeds_drop", "w", "plant", "p"),
                  "cache markers");
            check(wait([&] { return loads >= 3; }), "cache loads");
            SDL_Delay(50);
            check(a.stats().cacheBytes <= 8u * 1024 * 1024 && a.stats().cacheBytes == 6u * 1024 * 1024,
                  "resident cache limit");
            a.shutdown();
        }
        SDL_Quit();
        std::cout << "PASS: water, plant, contacts, pause, stale load, cache limit\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
