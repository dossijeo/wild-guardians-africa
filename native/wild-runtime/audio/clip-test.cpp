#include "prepare.h"
#include <algorithm>
#include <chrono>
#include <iostream>
#include <fstream>
#include <json.hpp>

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    const auto root = std::filesystem::u8path(argv[1]);
    size_t files = 0, bytes = 0, frames = 0;
    double sum = 0, peak = 0;
    auto check = [&](const std::filesystem::path &asset) {
        const auto start = std::chrono::steady_clock::now();
        auto clip = wild::audio::decode(asset, 90, true);
        const auto elapsed = std::chrono::duration<double, std::milli>(
            std::chrono::steady_clock::now() - start).count();
        if (clip.channels != 1 || !clip.frames()) throw std::runtime_error("Invalid mono voice");
        sum += elapsed;
        peak = std::max(peak, elapsed);
        ++files;
        frames += clip.frames();
        bytes += clip.data.size();
        std::cout << asset.filename().u8string() << ',' << clip.frames() << ',' << elapsed << '\n';
    };
    const auto index = nlohmann::json::parse(std::ifstream(root / "tutorial" / "index.json"));
    for (const auto &entry : index.at("records")) {
        const auto name = std::filesystem::u8path(entry.at("path").get<std::string>());
        if (name != name.filename() || name.extension() != ".opus") return 2;
        check(root / "tutorial" / name);
    }
    if (files != 40) return 2;
    for (unsigned i = 1; i <= 50; ++i)
        for (auto language : {"-es.opus", "-en.opus"}) {
            const auto id = std::string(i < 10 ? "0" : "") + std::to_string(i);
            check(root / "media" / "audio" / (id + language));
        }
    // Supersede queued work, as when a player skips ahead or changes language.
    wild::audio::VoicePreparation queue;
    const auto voices = root / "media" / "audio";
    queue.request(voices / "01-es.opus");
    queue.request({});
    queue.request(voices / "02-en.opus");
    auto expected = wild::audio::decode(voices / "02-en.opus", 90, true);
    wild::audio::Clip ready;
    const auto until = std::chrono::steady_clock::now() + std::chrono::seconds(5);
    while (!queue.take(ready)) {
        if (std::chrono::steady_clock::now() > until) return 4;
        std::this_thread::sleep_for(std::chrono::milliseconds(1));
    }
    if (expected.data != ready.data || queue.take(ready)) return 5;
    try {
        wild::audio::decode(root / "media" / "timeline.wgm", 90);
        return 3;
    } catch (const std::runtime_error &) {}
    std::cout << files << " voices frames=" << frames << " decoded=" << bytes
              << " sum_ms=" << sum << " max_ms=" << peak << '\n';
}
