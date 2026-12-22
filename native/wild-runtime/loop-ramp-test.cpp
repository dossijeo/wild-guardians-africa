#define SDL_MAIN_HANDLED
#include "gameplay-music-player.h"
#include <SDL3/SDL.h>
#include <atomic>
#include <iostream>
void check(bool v, const char *m) {
    if (!v)
        throw std::runtime_error(m);
}
int main() {
    try {
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        std::atomic<int> wraps{0}, attacks{0}, heads{0}, tails{0};
        auto stat = [](const auto &k) {
            GameplayMixWindow w;
            w.startFrame = k.window * 4800;
            w.endFrame = w.startFrame + 4800;
            w.mutedTracks = 10;
            w.pcm.assign(9600, 0);
            return w;
        };
        uint64_t expectedClock = 0; // accessed only on the mixer thread
        auto mix = [&](const GameplayMixQueue::Key &k) {
            GameplayMixWindow w;
            w.mutedTracks = 10;
            check(k.clock == expectedClock, "clock discontinuity");
            check(k.scene == (k.clock < 9600 ? "day" : "attack"), "unexpected scene");
            if (k.wrap) {
                check(!k.offset && !k.count && k.clock % 12000 == 0, "wrap slice");
                wraps++;
                w.startFrame = 12000;
                w.endFrame = 14400;
            } else {
                if (k.window == 0 && k.offset == 2400)
                    heads++;
                if (k.window == 2 && k.count == 2400)
                    tails++;
                w.startFrame = k.window * 4800 + k.offset;
                w.endFrame = w.startFrame + k.count.value();
            }
            if (k.scene == "attack")
                attacks++;
            w.pcm.assign((w.endFrame - w.startFrame) * 2, 0);
            auto plan = *k.ramp;
            expectedClock += w.endFrame - w.startFrame;
            for (auto tick = k.clock; tick < expectedClock; ++tick) {
                const double t = double(tick) / 48000.;
                plan.advance(t);
                check(std::abs(plan.value(0, t) - std::clamp((t - .41) / .12, 0., 1.)) < 1e-6,
                      "envelope drift across wrap");
            }
            return GameplayRampWindow{std::move(w), std::move(plan)};
        };
        GameplayMixQueue q(stat, {}, mix);
        GameplayMusicPlayer p(q);
        gameplay_scene::Levels l{};
        gameplay_scene::Policy policy{240, .01, .2, .12, {}};
        gameplay_scene::RampPlan plan(policy, l, 0);
        std::vector<GameplayMusicPlayer::Range> ranges{{0, 4800}, {4800, 9600}, {9600, 14400}};
        check(p.open(1, "a", "day", ranges, .3f, 2400, 0, plan), "open");
        p.pause(true);
        auto deadline = SDL_GetTicks() + 5000;
        uint64_t last = 0;
        auto pump = [&]() {
            p.pump();
            auto s = p.stats();
            check(s.status != GameplayMusicPlayer::Status::failed, s.error.c_str());
            check(s.cursor >= last && s.queuedWindows <= 2, "cursor or queue limit");
            last = s.cursor;
            check(SDL_GetTicks() < deadline, "timeout");
            SDL_Delay(3);
        };
        while (p.stats().queuedWindows < 2)
            pump();
        check(p.stats().cursor == 0, "paused");
        auto target = l;
        target[0] = 1;
        check(p.sceneRamp("attack", target), "scene");
        p.pause(false);
        while (p.stats().submittedWindows < 9 || p.stats().cursor < 26400)
            pump();
        check(tails >= 2 && heads >= 2 && wraps >= 2 && attacks >= 7, "missing loop segments");
        p.close();
        q.shutdown();
        SDL_Quit();
        std::cout << "two wraps, head/tail slices, scene and cursor OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        SDL_Quit();
        return 1;
    }
}
