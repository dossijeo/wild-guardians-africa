#define SDL_MAIN_HANDLED
#include "gameplay-music-player.h"
#include <SDL3/SDL.h>
#include <chrono>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <stdexcept>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
int main() {
    try {
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            struct State {
                std::mutex mu;
                std::condition_variable cv;
                bool entered = false, release = false, failNight = false, badNight = false;
            } state;
            GameplayMixQueue q([&](const GameplayMixQueue::Key &k) {
                std::unique_lock<std::mutex> lock(state.mu);
                if (k.scene == "night" && !state.failNight && !state.badNight) {
                    state.entered = true;
                    state.cv.notify_all();
                    state.cv.wait_for(lock, std::chrono::seconds(5), [&] { return state.release; });
                }
                if (k.scene == "night" && state.failNight)
                    throw std::runtime_error("scene decode failed");
                const bool bad = state.badNight;
                lock.unlock();
                GameplayMixWindow w;
                w.startFrame = k.window * 96000;
                w.endFrame = w.startFrame + 96000;
                if (k.scene == "night" && bad) {
                    ++w.startFrame;
                    ++w.endFrame;
                }
                w.decodedTracks = 10;
                w.mutedTracks = 0;
                w.pcm.assign(192000, 0);
                return w;
            });
            GameplayMusicPlayer p(q);
            std::vector<GameplayMusicPlayer::Range> layout{{0, 96000}, {96000, 192000}, {192000, 288000}};
            check(p.open(1, "a", "day", layout, .5f), "open");
            Uint64 deadline = SDL_GetTicks() + 5000;
            while (p.stats().queuedWindows < 2 && SDL_GetTicks() < deadline) {
                p.pump();
                SDL_Delay(2);
            }
            check(p.stats().queuedWindows == 2, "day buffering");
            check(p.scene("night"), "night request");
            {
                std::unique_lock<std::mutex> lock(state.mu);
                check(state.cv.wait_for(lock, std::chrono::seconds(3), [&] { return state.entered; }),
                      "night gate");
            }
            auto before = p.stats();
            SDL_Delay(100);
            p.pump();
            auto during = p.stats();
            check(during.cursor > before.cursor, "old cursor stalled");
            check(during.scene == "day" && during.pendingScene == "night" && during.queuedWindows > 0 &&
                      during.queuedWindows <= 2,
                  "old scene discarded");
            check(p.scene("attack"), "rapid replacement");
            {
                std::lock_guard<std::mutex> lock(state.mu);
                state.release = true;
            }
            state.cv.notify_all();
            deadline = SDL_GetTicks() + 5000;
            uint64_t beforeCommit = 0, afterCommit = 0;
            while (SDL_GetTicks() < deadline) {
                beforeCommit = p.stats().cursor;
                p.pump();
                auto s = p.stats();
                check(s.scene != "night", "stale scene played");
                check(s.queuedWindows <= 2, "too many windows");
                if (s.scene == "attack") {
                    afterCommit = s.cursor;
                    break;
                }
                SDL_Delay(2);
            }
            check(afterCommit >= beforeCommit && afterCommit - beforeCommit < 4096,
                  "cursor was not preserved");
            check(p.stats().scene == "attack", "replacement not confirmed");
            {
                std::lock_guard<std::mutex> lock(state.mu);
                state.failNight = true;
            }
            check(p.scene("night"), "failing request");
            deadline = SDL_GetTicks() + 5000;
            while (p.stats().error.empty() && SDL_GetTicks() < deadline) {
                p.pump();
                SDL_Delay(2);
            }
            auto failed = p.stats();
            check(failed.error == "scene decode failed" && failed.scene == "attack" &&
                      failed.status != GameplayMusicPlayer::Status::failed,
                  "failure discarded current audio");
            auto c = failed.cursor;
            SDL_Delay(50);
            p.pump();
            check(p.stats().cursor > c, "failure stopped old scene");
            {
                std::lock_guard<std::mutex> lock(state.mu);
                state.failNight = false;
                state.badNight = true;
            }
            check(p.scene("night"), "invalid range request");
            deadline = SDL_GetTicks() + 5000;
            while (p.stats().error.empty() && SDL_GetTicks() < deadline) {
                p.pump();
                SDL_Delay(2);
            }
            auto bad = p.stats();
            check(bad.error == "invalid scene range" && bad.scene == "attack" &&
                      bad.status != GameplayMusicPlayer::Status::failed,
                  "invalid replacement discarded old scene");
            p.close();
            q.shutdown();
        }
        SDL_Quit();
        std::cout << "delayed old cursor, rapid replacement, stable commit and failure fallback OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
