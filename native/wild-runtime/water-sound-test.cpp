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
        SDL_Quit();
        std::cout << "PASS: original WAV with dummy device, identities, stop, pause, late load\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
