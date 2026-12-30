#define SDL_MAIN_HANDLED
#include "gameplay-music-presentation.h"
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <atomic>
#include <mutex>
#include <condition_variable>
#include <chrono>
#include <iostream>
#include <thread>
#include <random>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
static void checkMissingDevice(const std::filesystem::path &dir) {
    SDL_SetMainReady();
    check(SDL_Init(0), "SDL init");
    check(!SDL_InitSubSystem(SDL_INIT_AUDIO), "expected missing driver");
    const std::string initError = SDL_GetError();
    check(!initError.empty(), "missing SDL diagnostic");
    std::atomic<int> calls{0};
    GameplayMixQueue q([&](const auto &) {
        ++calls;
        GameplayMixWindow w;
        w.startFrame = 0;
        w.endFrame = 24000;
        w.mutedTracks = 10;
        w.pcm.assign(48000, 0);
        return w;
    });
    GameplayMusicPresentation p(q);
    p.prepare(dir);
    GameplayMusicPresentation::Confirmed c{true, true, false, 1, 100, false, .4f};
    check(!p.update(c), "expected open failure");
    auto err = p.error();
    check(err.find("audio device:") != std::string::npos, "lost device cause");
    for (int i = 0; i < 100; i++)
        check(!p.update(c), "missing failure latch");
    check(calls == 0, "unexpected decode");
    p.leave();
    check(p.stats().status == GameplayMusicPlayer::Status::idle, "not idle");
    check(!p.update(c), "reentry should fail quietly");
    p.leave();
    bool missing = false;
    try {
        p.prepare(dir / "absent");
    } catch (const std::exception &e) {
        missing = true;
        std::cout << "asset error=" << e.what() << "\n";
    }
    check(missing, "missing asset accepted");
    q.shutdown();
    SDL_Quit();
    std::cout << "no audio driver init=" << initError << " open=" << err
              << "; 100 frames no retry; exit and reentry OK\n";
}
int main(int argc, char **argv) {
    try {
        const auto dir = std::filesystem::temp_directory_path() /
                         ("wild-music-" + std::to_string(std::random_device{}()));
        check(std::filesystem::create_directory(dir), "private index directory");
        using J = nlohmann::json;
        J windows = J::array();
        for (int i = 0; i < 4; ++i)
            windows.push_back({{"startSample", i * 24000}, {"endSample", (i + 1) * 24000}});
        J bank;
        bank["tracks"] = J::array({J{{"windows", windows}}});
        bank["source"]["navigation"]["sections"] = J::array({J{{"start", 1.5}, {"end", 2}}});
        const J index = {{"version", 1}, {"codec", "opus-wrs"}, {"packs", {{"a", bank}, {"b", bank}}}};
        std::ofstream(dir / "index.json") << index;
        if (argc == 2 && std::string(argv[1]) == "--no-device") {
            checkMissingDevice(dir);
            std::filesystem::remove(dir / "index.json");
            std::filesystem::remove(dir);
            return 0;
        }
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(SDL_INIT_AUDIO), SDL_GetError());
        std::atomic<int> calls{0};
        GameplayMixQueue q([&](const GameplayMixQueue::Key &k) {
            ++calls;
            GameplayMixWindow w;
            w.mutedTracks = 10;
            if (k.wrap) {
                w.startFrame = 81600;
                w.endFrame = 96000;
            } else {
                w.startFrame = k.window * 24000;
                w.endFrame = w.startFrame + 24000;
            }
            w.pcm.assign((w.endFrame - w.startFrame) * 2, k.scene == "attack" ? 100 : 10);
            return w;
        });
        GameplayMusicPresentation p(q);
        p.prepare(dir);
        GameplayMusicPresentation::Confirmed c{true, true, true, 1, 100, false, .4f};
        auto pump = [&](auto predicate) {
            auto end = SDL_GetTicks() + 4000;
            while (!predicate()) {
                if (!p.update(c)) throw std::runtime_error(p.error());
                check(SDL_GetTicks() < end, "timeout");
                SDL_Delay(3);
            }
        };
        pump([&] { return p.stats().queuedWindows == 2; });
        check(p.stats().cursor == 0, "paused cursor");
        int before = calls;
        for (int n = 0; n < 40; n++)
            check(p.update(c), "repeat");
        check(calls == before, "reopened on same state");
        c.suspended = false;
        pump([&] { return p.stats().cursor > 1024; });
        c.suspended = true;
        check(p.update(c), "pause");
        auto cursor = p.stats().cursor;
        SDL_Delay(25);
        check(p.stats().cursor == cursor, "pause drift");
        c.raid = true;
        pump([&] { return p.stats().scene == "attack"; });
        check(p.stats().cursor == cursor, "scene cursor changed");
        auto checkGain = [&](float slider, float expected) {
            c.gain = slider;
            check(p.update(c), "gain");
            check(std::abs(p.stats().gain - expected) < .0001f, "background music gain");
            check(p.stats().cursor == cursor, "gain change moved paused cursor");
        };
        checkGain(0.f, 0.f);
        checkGain(.2f, .25454545f);
        checkGain(1.f, 1.f);
        checkGain(.85f, .90f);
        checkGain(.55f, .70f);
        c.day = 2;
        c.raid = false;
        check(p.update(c), "pack update");
        check(std::abs(p.stats().gain - .70f) < .0001f, "music balance lost at dawn");
        pump([&] { return p.stats().queuedWindows == 2; });
        check(p.stats().cursor == 0 && p.stats().scene == "day", "pack transition");
        c.enabled = false;
        check(p.update(c), "disable");
        check(p.stats().status == GameplayMusicPlayer::Status::idle, "disable not closed");
        c.enabled = true;
        check(p.update(c), "enable");
        pump([&] { return p.stats().queuedWindows == 2; });
        auto start = std::chrono::steady_clock::now();
        p.leave();
        check(std::chrono::steady_clock::now() - start < std::chrono::milliseconds(200), "leave blocked");
        check(p.stats().status == GameplayMusicPlayer::Status::idle, "leave not idle");
        q.shutdown();
        std::mutex mu;
        std::condition_variable cv;
        bool entered = false, release = false;
        GameplayMixQueue slow([&](const GameplayMixQueue::Key &) {
            std::unique_lock<std::mutex> l(mu);
            entered = true;
            cv.notify_all();
            cv.wait_for(l, std::chrono::seconds(4), [&] { return release; });
            GameplayMixWindow w;
            w.startFrame = 0;
            w.endFrame = 24000;
            w.mutedTracks = 10;
            w.pcm.assign(48000, 0);
            return w;
        });
        GameplayMusicPresentation delayed(slow);
        delayed.prepare(dir);
        std::filesystem::remove(dir / "index.json");
        std::filesystem::remove(dir);
        c = {true, true, false, 1, 100, false, .4f};
        check(delayed.update(c), "delayed start");
        {
            std::unique_lock<std::mutex> l(mu);
            check(cv.wait_for(l, std::chrono::seconds(2), [&] { return entered; }), "worker did not start");
        }
        start = std::chrono::steady_clock::now();
        delayed.leave();
        check(std::chrono::steady_clock::now() - start < std::chrono::milliseconds(200),
              "leave waited on decode");
        {
            std::lock_guard<std::mutex> l(mu);
            release = true;
        }
        cv.notify_all();
        slow.shutdown();
        SDL_Quit();
        std::cout << "dummy: stable updates, pause, scene cursor, gain, pack, disable and leave OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        SDL_Quit();
        return 1;
    }
}
