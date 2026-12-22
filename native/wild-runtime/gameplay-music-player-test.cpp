#define SDL_MAIN_HANDLED
#include "gameplay-music-player.h"
#include <SDL3/SDL.h>
#include <chrono>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <stdexcept>
#include <vector>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
static void checkLoop() {
    using P = GameplayMusicPlayer;
    const std::vector<P::Range> layout{{0, 9600}, {9600, 19200}, {19200, 21600}};
    const uint64_t fade = 4800, duration = layout.back().end;
    // The overlap spans the short last window and part of the one before it.
    uint64_t cursor = 0;
    for (unsigned cycle = 0; cycle < 3; ++cycle) {
        auto first = gameplay_loop::locate(layout, fade, cursor);
        check(first && !first->wrap && !first->window && first->offset == (cycle ? fade : 0),
              "loop head offset");
        const auto middle = gameplay_loop::locate(layout, fade, first->end);
        check(middle && middle->window == 1 && !middle->wrap, "middle slice");
        const auto tail = gameplay_loop::locate(layout, fade, middle->end);
        check(tail && tail->wrap && tail->end == duration + cycle * (duration - fade) &&
                  tail->end - tail->start == fade, "wrap slice");
        cursor = tail->end;
    }
    GameplayMixQueue q([&](const GameplayMixQueue::Key &key) {
        GameplayMixWindow w;
        const auto r = key.wrap ? P::Range{duration - fade, duration} : layout.at(key.window);
        w.startFrame = r.start;
        w.endFrame = r.end;
        w.pcm.assign((w.endFrame - w.startFrame) * 2, 100);
        w.decodedTracks = 10;
        return w;
    });
    P p(q);
    check(p.open(1, "a", "day", layout, .5f, fade), "loop start");
    uint64_t last = 0;
    const auto deadline = SDL_GetTicks() + 5000;
    while (last < cursor + 512) {
        p.pump();
        auto s = p.stats();
        check(s.status != P::Status::failed && s.status != P::Status::ended &&
                  s.queuedWindows <= 2 && s.cursor >= last, "loop playback");
        last = s.cursor;
        check(SDL_GetTicks() < deadline, "loop stalled");
        SDL_Delay(2);
    }
    p.close();
    check(p.open(2, "b", "night", layout, .5f, fade, duration - fade + 500), "start inside fade");
    p.pause(true);
    check(p.scene("attack"), "replace in-flight wrap");
    p.close();
    check(p.stats().status == P::Status::idle && p.stats().queuedWindows == 0, "retire wrap");
    q.shutdown();
}

static void checkPackage(const std::filesystem::path &directory) {
    std::ifstream input(directory / "index.json");
    const auto index = nlohmann::json::parse(input);
    GameplayMixQueue queue(directory);
    GameplayMusicPlayer player(queue);
    uint64_t session = 0;
    for (const std::string pack : {"a", "b"}) {
        std::vector<GameplayMusicPlayer::Range> layout;
        for (auto &w : index.at("packs").at(pack).at("tracks").at(0).at("windows"))
            layout.push_back({w.at("startSample").get<uint64_t>(), w.at("endSample").get<uint64_t>()});
        check(layout.size() > 2, "short package");
        check(player.open(++session, pack, "day", layout, .4f), "real package open");
        player.pause(true);
        auto waitFor = [&](auto ready) {
            const auto deadline = SDL_GetTicks() + 15000;
            for (;;) {
                player.pump();
                auto s = player.stats();
                check(s.status != GameplayMusicPlayer::Status::failed, s.error.c_str());
                check(s.queuedWindows <= 2, "too many real windows");
                if (ready(s))
                    return s;
                check(SDL_GetTicks() < deadline, "real playback timeout");
                SDL_Delay(3);
            }
        };
        auto first = waitFor([](auto &s) { return s.queuedWindows == 2; });
        check(first.cursor == 0 && first.submittedWindows == 2, "prebuffer in pause");
        player.pause(false);
        waitFor([](auto &s) { return s.cursor > 0; });
        player.pause(true);
        const auto cursor = player.stats().cursor;
        check(player.scene("attack"), "change music");
        auto attack = waitFor([](auto &s) { return s.scene == "attack" && s.queuedWindows == 2; });
        check(attack.cursor == cursor && attack.submittedWindows == 4, "scene cursor mismatch");
        player.pause(false);
        waitFor([&](auto &s) { return s.cursor > cursor; });
        player.close();
        const auto duration = layout.back().end;
        const auto &last = index.at("packs").at(pack).at("source").at("navigation").at("sections").back();
        std::vector<gameplay_wrap::Range> ranges;
        for (auto r : layout)
            ranges.push_back({r.start, r.end});
        const auto fade = gameplay_wrap::plan(ranges, last.at("start"), last.at("end")).fadeFrames;
        check(player.open(++session, pack, "day", layout, .4f, fade, duration - fade - 24000),
              "package loop start");
        player.pause(true);
        waitFor([](auto &s) { return s.queuedWindows == 2; });
        player.pause(false);
        waitFor([&](auto &s) { return s.cursor > duration - fade + 12000; });
        player.pause(true);
        const auto at = player.stats().cursor;
        check(at < duration && player.scene("night") && player.scene("attack"), "switch inside wrap");
        auto replacement = waitFor([](auto &s) { return s.scene == "attack" && s.queuedWindows == 2; });
        check(replacement.cursor == at && replacement.lastWindow == 0 && replacement.error.empty(),
              "paused wrap replacement");
        player.pause(false);
        auto resumed = waitFor([&](auto &s) { return s.cursor > duration + 12000; });
        check(resumed.status == GameplayMusicPlayer::Status::playing && resumed.scene == "attack",
              "loop failed to resume");
        player.close();
        std::cout << "SDL pack=" << pack << " day -> attack cursor=" << cursor << " OK\n";
    }
    queue.shutdown();
}
int main(int argc, char **argv) {
    try {
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        {
            struct Shared {
                std::mutex mu;
                std::condition_variable cv;
                bool entered = false, release = false, entered2 = false, release2 = false;
                std::vector<GameplayMixQueue::Key> calls;
            } shared;
            GameplayMixQueue q([&](const GameplayMixQueue::Key &k) {
                std::unique_lock<std::mutex> l(shared.mu);
                shared.calls.push_back(k);
                if (k.session == 1 && k.scene == "day" && k.window == 1) {
                    shared.entered = true;
                    shared.cv.notify_all();
                    shared.cv.wait_for(l, std::chrono::seconds(5), [&] { return shared.release; });
                }
                if (k.session == 2 && k.window == 0) {
                    shared.entered2 = true;
                    shared.cv.notify_all();
                    shared.cv.wait_for(l, std::chrono::seconds(5), [&] { return shared.release2; });
                }
                l.unlock();
                GameplayMixWindow r;
                r.startFrame = k.window * 9600;
                r.endFrame = r.startFrame + (k.window == 2 ? 2400 : 9600);
                r.decodedTracks = 10;
                r.mutedTracks = 0;
                r.pcm.assign((r.endFrame - r.startFrame) * 2, 0);
                return r;
            });
            GameplayMusicPlayer p(q);
            std::vector<GameplayMusicPlayer::Range> layout{{0, 9600}, {9600, 19200}, {19200, 21600}};
            check(p.open(1, "a", "day", layout, .5f), "open");
            Uint64 deadline = SDL_GetTicks() + 5000;
            while (p.stats().submittedWindows < 1 && SDL_GetTicks() < deadline) {
                p.pump();
                SDL_Delay(2);
            }
            check(p.stats().submittedWindows == 1, "first window");
            {
                std::unique_lock<std::mutex> l(shared.mu);
                check(shared.cv.wait_for(l, std::chrono::seconds(3), [&] { return shared.entered; }),
                      "prefetch not entered");
            }
            p.pause(true);
            auto before = p.stats().cursor;
            SDL_Delay(40);
            check(p.stats().cursor == before, "paused cursor moved");
            check(p.scene("night"), "scene change");
            {
                std::lock_guard<std::mutex> l(shared.mu);
                shared.release = true;
            }
            shared.cv.notify_all();
            deadline = SDL_GetTicks() + 5000;
            while (p.stats().submittedWindows < 3 && SDL_GetTicks() < deadline) {
                p.pump();
                check(p.stats().queuedWindows <= 2, "queue bound");
                SDL_Delay(2);
            }
            check(p.stats().submittedWindows == 3, "prefetch after scene");
            const auto cursor = p.stats().cursor;
            SDL_Delay(35);
            p.pump();
            check(p.stats().cursor == cursor && p.stats().queuedWindows == 2, "paused buffering");
            p.volume(.25f);
            check(std::abs(p.stats().gain - .25f) < .0001f, "volume");
            p.pause(false);
            deadline = SDL_GetTicks() + 5000;
            size_t maxWindows = 0;
            while (p.stats().status != GameplayMusicPlayer::Status::ended && SDL_GetTicks() < deadline) {
                p.pump();
                auto s = p.stats();
                maxWindows = std::max(maxWindows, s.queuedWindows);
                check(s.status != GameplayMusicPlayer::Status::failed, s.error.c_str());
                SDL_Delay(2);
            }
            auto end = p.stats();
            check(end.status == GameplayMusicPlayer::Status::ended, "final window");
            check(end.submittedWindows == 4 && end.lastWindow == 2 && maxWindows <= 2, "window sequence");
            {
                std::lock_guard<std::mutex> l(shared.mu);
                std::vector<size_t> night;
                for (const auto &k : shared.calls)
                    if (k.session == 1 && k.scene == "night")
                        night.push_back(k.window);
                check(night == std::vector<size_t>({0, 1, 2}), "night request order");
            }
            p.close();
            check(p.stats().status == GameplayMusicPlayer::Status::idle, "retire");
            check(!q.request({1, "a", "day", 0}), "retired session accepted");
            check(p.open(2, "a", "day", layout, .5f), "second open");
            {
                std::unique_lock<std::mutex> l(shared.mu);
                check(shared.cv.wait_for(l, std::chrono::seconds(3), [&] { return shared.entered2; }),
                      "retire gate");
            }
            p.close();
            check(p.open(3, "b", "attack", layout, .5f), "third open");
            {
                std::lock_guard<std::mutex> l(shared.mu);
                shared.release2 = true;
            }
            shared.cv.notify_all();
            deadline = SDL_GetTicks() + 5000;
            while (p.stats().submittedWindows < 1 && SDL_GetTicks() < deadline) {
                p.pump();
                check(p.stats().status != GameplayMusicPlayer::Status::failed, "stale result after retire");
                SDL_Delay(2);
            }
            check(p.stats().submittedWindows == 1, "new session did not start");
            p.close();
            q.shutdown();
        }
        checkLoop();
        if (argc == 2)
            checkPackage(std::filesystem::u8path(argv[1]));
        SDL_Quit();
        std::cout << "SDL dummy: order, prefetch <=2, pause, scene invalidation, end and retire OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        SDL_Quit();
        return 1;
    }
}
