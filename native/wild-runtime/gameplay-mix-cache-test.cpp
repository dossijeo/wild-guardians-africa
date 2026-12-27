#include "gameplay-mix-queue.h"
#include <chrono>
#include <thread>
#include <iostream>
#include <fstream>
#include <random>
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
using J = nlohmann::json;
int main() {
    try {
        const auto dir = std::filesystem::temp_directory_path() /
                         ("wild-music-cache-" + std::to_string(std::random_device{}()));
        check(std::filesystem::create_directory(dir), "private index directory");
        J windows = J::array();
        for (int i = 0; i < 4; i++)
            windows.push_back({{"startByte", 0},
                               {"endByte", 1}, {"decodedSamples", 24000},
                               {"firstSample", i * 24000},
                               {"startSample", i * 24000},
                               {"endSample", (i + 1) * 24000}});
        J index = {{"version", 1}, {"codec", "opus-wrs"}, {"masterScale", 1}};
        for (auto id : {"a", "b"}) {
            J bank;
            bank["tracks"] = J::array();
            for (int i = 0; i < 10; i++) {
                auto stem = "s" + std::to_string(i);
                bank["tracks"].push_back(
                    {{"id", stem}, {"file", std::string(id) + ".wrs"}, {"windows", windows}});
            }
            bank["source"]["safetyGain"] = 1;
            bank["source"]["navigation"]["sections"] = J::array({J{{"start", 1.5}, {"end", 2}}});
            for (auto scene : {"day", "night", "attack"})
                bank["policy"]["levels"][scene] = J::array({0, 0, 0, 0, 0, 0, 0, 0, 0, 0});
            index["packs"][id] = bank;
        }
        auto write = [&](const J &j) {
            std::ofstream o(dir / "index.json");
            o << j;
        };
        write(index);
        auto direct = mixGameplayWindow(dir, "a", "day", 0);
        auto wrap = mixGameplayWrapWindow(dir, "a", "day", 3);
        check(direct.pcm.size() == 48000 && wrap.pcm.size() == 28800, "direct slices");
        GameplayMixQueue q(dir);
        check(q.begin(1), "begin");
        auto take = [&](uint64_t id, const char *scene, size_t n, bool isWrap) {
            auto t = q.request({id, "a", scene, n, isWrap});
            check(t, "request");
            std::optional<GameplayMixQueue::Result> r;
            auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(5);
            while (!(r = q.take())) {
                check(std::chrono::steady_clock::now() < deadline, "timeout");
                std::this_thread::sleep_for(std::chrono::milliseconds(2));
            }
            check(r->ticket == t, "ticket");
            return *std::move(r);
        };
        auto first = take(1, "day", 0, false);
        check(first.window && first.window->pcm == direct.pcm, "uncached differs");
        index["version"] = 99;
        write(index);
        auto second = take(1, "attack", 1, false);
        check(second.window && second.window->startFrame == 24000, "snapshot not retained");
        auto cross = take(1, "day", 3, true);
        check(cross.window && cross.window->pcm == wrap.pcm && cross.window->startFrame == 81600,
              "wrap differs");
        auto head = take(1, "day", 0, false);
        check(head.window && head.window->endFrame == 24000, "head missing");
        bool rejected = false;
        try {
            mixGameplayWindow(dir, "a", "day", 0);
        } catch (const std::exception &) {
            rejected = true;
        }
        check(rejected, "direct corrupt accepted");
        q.retire(1);
        check(q.begin(2), "new session");
        auto bad = take(2, "day", 0, false);
        check(!bad.window && !bad.error.empty(), "corrupt session accepted");
        index["version"] = 1;
        index["packs"]["a"]["tracks"][0]["file"] = "../bad";
        write(index);
        q.retire(2);
        check(q.begin(3), "begin path");
        auto path = take(3, "day", 0, false);
        check(!path.window && path.error.find("path") != std::string::npos, "unsafe path accepted");
        q.shutdown();
        std::filesystem::remove(dir / "index.json");
        std::filesystem::remove(dir);
        std::cout
            << "cached/direct PCM, wrap/head, corrupt index, per-session snapshot and path validation OK\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << "\n";
        return 1;
    }
}
