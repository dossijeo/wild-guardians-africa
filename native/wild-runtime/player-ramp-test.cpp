#define SDL_MAIN_HANDLED
#include "gameplay-music-player.h"
#include <SDL3/SDL.h>
#include <atomic>
#include <iostream>
void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
void real(const std::filesystem::path &dir) {
    auto index = loadGameplayMusicIndex(dir);
    GameplayMixQueue q(dir);
    GameplayMusicPlayer p(q);
    uint64_t session = 0;
    for (const std::string pack : {"a", "b"}) {
        auto &bank = index.at("packs").at(pack);
        auto &policy = bank.at("policy");
        auto &levels = policy.at("levels");
        gameplay_scene::Policy cfg{
            policy.at("bpm"), policy.at("gridOffset"), policy.at("quantize"), policy.at("fade"), {}};
        for (auto &anchor : policy.at("anchors"))
            cfg.anchor.at(std::stoul(anchor.get<std::string>().substr(1))) = true;
        gameplay_scene::RampPlan plan(cfg, levels.at("day").get<gameplay_scene::Levels>(), 0);
        std::vector<GameplayMusicPlayer::Range> layout;
        for (auto &w : bank.at("tracks").at(0).at("windows"))
            layout.push_back({w.at("startSample").get<uint64_t>(), w.at("endSample").get<uint64_t>()});
        check(p.open(++session, pack, "day", layout, .3f, 0, 0, plan), "real open");
        p.pause(true);
        const auto limit = SDL_GetTicks() + 18000;
        auto pump = [&] {
            p.pump();
            auto s = p.stats();
            check(!p.failed(), s.error.c_str());
            check(SDL_GetTicks() < limit && s.queuedWindows <= 2, "prefetch timeout or overflow");
            SDL_Delay(3);
        };
        while (p.stats().submittedWindows < 1)
            pump();
        auto target = levels.at("attack").get<gameplay_scene::Levels>();
        check(p.sceneRamp("attack", target), "replace prefetch");
        while (p.stats().submittedWindows < 2) {
            check(p.sceneRamp("attack", target), "repeat attack scene");
            pump();
        }
        auto s = p.stats();
        check(!s.cursor && s.scene == "attack" && s.lastWindow == 1 && s.queuedWindows == 2,
              "paused real transition");
        p.pause(false);
        while (!p.stats().cursor)
            pump();
        p.close();
        std::cout << "SDL ramp pack " << pack << " OK\n";
    }
    q.shutdown();
}
int main(int argc, char **argv) {
    try {
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        if (argc == 2)
            real(std::filesystem::u8path(argv[1]));
        std::atomic<int> attacks{0};
        auto normal = [](const auto &k) {
            GameplayMixWindow w;
            w.startFrame = k.window * 24000;
            w.endFrame = w.startFrame + 24000;
            w.mutedTracks = 10;
            w.pcm.assign(48000, 0);
            return w;
        };
        auto mix = [&](const GameplayMixQueue::Key &k) {
            if (k.scene == "attack")
                attacks++;
            auto w = normal(k);
            auto p = *k.ramp;
            p.advance(double(k.clock + 23999) / 48000.);
            return GameplayRampWindow{std::move(w), std::move(p)};
        };
        GameplayMixQueue q(normal, {}, mix);
        GameplayMusicPlayer p(q);
        gameplay_scene::Levels l{};
        gameplay_scene::Policy policy{110, 1.437, 1, 2, {}};
        gameplay_scene::RampPlan plan(policy, l, 0);
        std::vector<GameplayMusicPlayer::Range> ranges{{0, 24000}, {24000, 48000}, {48000, 72000}};
        check(!p.open(1, "a", "day", ranges, .3f, 100, 1, plan), "nonzero ramp origin admitted");
        check(p.open(2, "a", "day", ranges, .3f, 0, 0, plan), "open");
        check(!p.scene("attack"), "plain scene on ramp");
        p.pause(true);
        auto deadline = SDL_GetTicks() + 4000;
        auto pump = [&]() {
            p.pump();
            check(p.stats().status != GameplayMusicPlayer::Status::failed, p.stats().error.c_str());
            check(SDL_GetTicks() < deadline, "timeout");
            SDL_Delay(3);
        };
        while (p.stats().queuedWindows < 2)
            pump();
        auto c = p.stats().cursor;
        auto target = l;
        target[0] = 1;
        check(p.sceneRamp("attack", target), "scene");
        SDL_Delay(30);
        check(p.stats().cursor == c, "pause moved");
        p.pause(false);
        while (p.stats().submittedWindows < 3)
            pump();
        check(attacks.load() == 1 && p.stats().lastWindow == 2, "third mix not submitted");
        check(p.stats().cursor > c, "cursor");
        p.close();
        q.shutdown();
        SDL_Quit();
        std::cout << "two windows, ramp scene after queued audio, pause, cursor and wrap guard OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        SDL_Quit();
        return 1;
    }
}
