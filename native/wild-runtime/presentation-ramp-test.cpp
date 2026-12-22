#define SDL_MAIN_HANDLED
#include "gameplay-music-presentation.h"
#include <SDL3/SDL.h>
#include <atomic>
#include <iostream>
void check(bool v, const char *m) {
    if (!v)
        throw std::runtime_error(m);
}
static void exerciseBank(const std::filesystem::path &dir, int day, uint64_t queuedEnd) {
    GameplayMixQueue q(dir);
    GameplayMusicPresentation p(q, true);
    p.prepare(dir);
    GameplayMusicPresentation::Confirmed c{true, true, true, day, 100, false, .4f};
    const auto deadline = SDL_GetTicks() + 30000;
    auto pump = [&] {
        if (!p.update(c))
            throw std::runtime_error(p.error());
        check(SDL_GetTicks() < deadline && p.stats().queuedWindows <= 2, "queue limit or timeout");
        SDL_Delay(3);
    };
    while (p.stats().queuedWindows < 2)
        pump();
    check(!p.stats().cursor && p.stats().scene == "day", "start paused");
    c.raid = true;
    pump();
    check(!p.stats().cursor && p.stats().scene == "attack", "scene in pause");
    c.suspended = false;
    while (p.stats().cursor <= queuedEnd + 4800)
        pump();
    check(p.stats().submittedWindows >= 3 && p.stats().scene == "attack", "no new mix");
    c.suspended = true;
    pump();
    const auto cursor = p.stats().cursor;
    SDL_Delay(50);
    pump();
    check(p.stats().cursor == cursor, "pause drift");
    std::cout << "PASS real presentation day=" << day << " queuedEnd=" << queuedEnd << " cursor=" << cursor
              << std::endl;
    p.leave();
    q.shutdown();
}
int main(int argc, char **argv) {
    try {
        check(argc == 2, "dir");
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        std::ifstream f(std::filesystem::u8path(argv[1]) / "index.json");
        auto idx = nlohmann::json::parse(f);
        std::atomic<int> stat{0}, ramps{0};
        std::atomic<bool> levelsOK{true};
        auto make = [&](const GameplayMixQueue::Key &k) {
            const auto &w = idx.at("packs").at(k.pack).at("tracks").at(0).at("windows").at(k.window);
            GameplayMixWindow out;
            out.startFrame = w.at("startSample");
            out.endFrame = w.at("endSample");
            out.mutedTracks = 10;
            out.pcm.assign((out.endFrame - out.startFrame) * 2, 0);
            return out;
        };
        auto plain = [&](const GameplayMixQueue::Key &k) {
            stat++;
            return make(k);
        };
        auto ramp = [&](const GameplayMixQueue::Key &k) {
            ramps++;
            auto p = *k.ramp;
            auto &vals = idx.at("packs").at(k.pack).at("policy").at("levels").at("day");
            for (int i = 0; i < 10; i++)
                if (std::abs(p.value(i, 0) - vals.at(i).get<double>()) > 1e-8)
                    levelsOK = false;
            auto w = make(k);
            p.advance(double(k.clock + w.endFrame - w.startFrame - 1) / 48000.);
            return GameplayRampWindow{std::move(w), std::move(p)};
        };
        for (int day : {1, 2})
            for (bool enabled : {false, true}) {
                GameplayMixQueue q(plain, {}, ramp);
                GameplayMusicPresentation p(q, enabled);
                p.prepare(std::filesystem::u8path(argv[1]));
                GameplayMusicPresentation::Confirmed c{true, true, true, day, 100, false, .4f};
                auto until = SDL_GetTicks() + 5000;
                while (p.stats().queuedWindows < 2) {
                    if (!p.update(c))
                        throw std::runtime_error(p.error());
                    check(SDL_GetTicks() < until, "timeout");
                    SDL_Delay(3);
                }
                check(p.stats().cursor == 0, "pause");
                int before = stat + ramps;
                for (int n = 0; n < 40; n++)
                    check(p.update(c), "repeat");
                check(stat + ramps == before, "extra request");
                c.raid = true;
                check(p.update(c), "scene");
                p.leave();
                q.shutdown();
            }
        check(stat > 0 && ramps > 0 && levelsOK, "routing or levels");
        for (int day : {1, 2}) {
            const auto &windows = idx.at("packs").at(day % 2 ? "a" : "b").at("tracks").at(0).at("windows");
            exerciseBank(std::filesystem::u8path(argv[1]), day,
                         windows.at(1).at("endSample").get<uint64_t>());
        }
        SDL_Quit();
        std::cout << "static and opt-in ramps, real bank levels, pause and scene request OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        SDL_Quit();
        return 1;
    }
}
