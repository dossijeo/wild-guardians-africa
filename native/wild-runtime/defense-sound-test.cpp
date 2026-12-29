#include "defense-sound.h"
#include <condition_variable>
#include <mutex>
#include <chrono>
#include <iostream>
#include <stdexcept>
#include <thread>
void ok(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
struct Gate {
    std::mutex m;
    std::condition_variable cv;
    bool entered = false, release = false;
};
int main() {
    try {
        ok(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        Gate g;
        DefenseSound d([&](const auto &, SDL_AudioSpec &spec, std::vector<Uint8> &bytes) {
            std::unique_lock<std::mutex> l(g.m);
            g.entered = true;
            g.cv.notify_all();
            if (!g.cv.wait_for(l, std::chrono::seconds(4), [&] { return g.release; }))
                return false;
            spec = {SDL_AUDIO_S16, 1, 44100};
            bytes.assign(8820, 0);
            return true;
        });
        d.open(1);
        auto t = std::chrono::steady_clock::now();
        ok(d.play("ui_buy"), "admit");
        ok(!d.play("ui_buy"), "dedup");
        ok(d.play("farm_crop_to_crate"), "second");
        auto ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count();
        {
            std::unique_lock<std::mutex> l(g.m);
            ok(g.cv.wait_for(l, std::chrono::seconds(2), [&] { return g.entered; }), "worker did not start");
        }
        ok(ms < 100, "play blocked");
        {
            std::lock_guard<std::mutex> l(g.m);
            g.release = true;
        }
        g.cv.notify_all();
        for (int i = 0; i < 200 && d.stats().played < 2; ++i) {
            d.pump();
            SDL_Delay(2);
        }
        auto s = d.stats();
        ok(s.played == 2 && s.recent == std::vector<std::string>({"ui_buy", "farm_crop_to_crate"}), "order");
        ok(s.cacheBytes == 17640, "cache size");
        d.suspend(true);
        ok(!d.play("ui_buy"), "pause admission");
        d.suspend(false);
        d.close();
        ok(d.stats().queued == 0 && d.stats().cacheBytes == 0, "close clears");
        d.open(1);
        d.pump();
        ok(d.stats().queued == 0, "session leak");
        d.suspend(true);
        ok(!d.play("farm_seeds_drop"), "paused field contact");
        d.suspend(false);
        ok(d.play("farm_seeds_drop") && d.play("eco_gain"), "admit microevent contact and credit");
        d.open(.7f);
        for (int i = 0; i < 200 && d.stats().played < 2; ++i) {
            d.pump();
            SDL_Delay(2);
        }
        ok(d.stats().recent == std::vector<std::string>({"farm_seeds_drop", "eco_gain"}), "field order");
        d.open(.5f);
        d.close();
        Gate delayed;
        DefenseSound late([&](const auto &, SDL_AudioSpec &spec, std::vector<Uint8> &bytes) {
            std::unique_lock<std::mutex> l(delayed.m);
            delayed.entered = true;
            delayed.cv.notify_all();
            if (!delayed.cv.wait_for(l, std::chrono::seconds(4), [&] { return delayed.release; }))
                return false;
            spec = {SDL_AUDIO_S16, 1, 44100};
            bytes.assign(8820, 0);
            return true;
        });
        late.open(1);
        ok(late.play("ui_buy"), "late admit");
        {
            std::unique_lock<std::mutex> l(delayed.m);
            ok(delayed.cv.wait_for(l, std::chrono::seconds(2), [&] { return delayed.entered; }),
               "late start");
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(550));
        late.pump();
        ok(late.stats().expired == 1 && late.stats().played == 0, "expired playback");
        late.suspend(true);
        {
            std::lock_guard<std::mutex> l(delayed.m);
            delayed.release = true;
        }
        delayed.cv.notify_all();
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
        late.suspend(false);
        late.pump();
        ok(late.stats().played == 0 && late.stats().cacheBytes == 0, "stale after pause");
        late.close();
        late.open(1);
        late.pump();
        ok(late.stats().played == 0, "stale next world");
        late.close();
        late.shutdown();
        d.shutdown();
        struct Locking {
            std::mutex m;
            std::condition_variable cv;
            int calls = 0;
            bool release = false;
        } lock;
        DefenseSound persistent([&](const auto &, SDL_AudioSpec &spec, std::vector<Uint8> &bytes) {
            std::unique_lock<std::mutex> l(lock.m);
            ++lock.calls;
            lock.cv.notify_all();
            if (lock.calls == 1)
                if (!lock.cv.wait_for(l, std::chrono::seconds(4), [&] { return lock.release; }))
                    return false;
            spec = {SDL_AUDIO_S16, 1, 44100};
            bytes.assign(8820, 0);
            return true;
        });
        persistent.open(1);
        ok(persistent.play("ui_buy"), "blocked admit");
        {
            std::unique_lock<std::mutex> l(lock.m);
            ok(lock.cv.wait_for(l, std::chrono::seconds(2), [&] { return lock.calls == 1; }),
               "blocked start");
        }
        auto begin = std::chrono::steady_clock::now();
        persistent.close();
        double closeMs =
            std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - begin).count();
        ok(closeMs < 100, "close waited for loader");
        persistent.open(1);
        ok(persistent.play("eco_crop_sold"), "reopen admit");
        {
            std::lock_guard<std::mutex> l(lock.m);
            lock.release = true;
        }
        lock.cv.notify_all();
        {
            std::unique_lock<std::mutex> l(lock.m);
            ok(lock.cv.wait_for(l, std::chrono::seconds(2), [&] { return lock.calls == 2; }),
               "reopened load");
        }
        for (int i = 0; i < 200 && !persistent.stats().played; ++i) {
            persistent.pump();
            SDL_Delay(2);
        }
        auto r = persistent.stats();
        ok(r.played == 1 && r.recent == std::vector<std::string>{"eco_crop_sold"}, "old world leaked");
        persistent.close();
        persistent.shutdown();
        std::cout << "blocked close_ms=" << closeMs << " reopening and generation OK\n";
        SDL_Quit();
        std::cout << "dummy order/dedup/pause/close OK cache=" << s.cacheBytes << " play_ms=" << ms << "\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
