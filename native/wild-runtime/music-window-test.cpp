#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "gameplay-mix-queue.h"
#include <chrono>
#include <json.hpp>
#include <iostream>
#include <cstdio>
#include <fcntl.h>
#include <io.h>

namespace {

void compareTrack(const char *pack, int i) {
    using namespace music_window;
    const auto index = nlohmann::json::parse(std::ifstream("index.json"));
    const auto &track = index.at("packs").at(pack).at("tracks").at(i);
    const auto file = std::filesystem::u8path(track.at("file").get<std::string>());
    uint64_t next = 0;
    int peak = 0;
    const auto &windows = track.at("windows");
    size_t number = 0;
    for (const auto &w : windows) {
        Range range{w.at("startByte"), w.at("endByte"), w.at("firstSample"), w.at("startSample"),
                    w.at("endSample"), size_t(i), number++, w.at("decodedSamples")};
        if (range.startSample != next)
            throw std::runtime_error("gap or overlap");
        if (range.window == 0) {
            auto reject = [&](Range bad) {
                try { (void)decode(file, bad); }
                catch (const std::runtime_error &) { return; }
                throw std::runtime_error("mismatched WRS span accepted");
            };
            auto bad = range;
            ++bad.startByte;
            reject(bad);
            bad = range;
            bad.track = (bad.track + 1) % 10;
            reject(bad);
        }
        auto pcm = decode(file, range);
        if (pcm.size() != 2 * (range.endSample - next))
            throw std::runtime_error("decoded length");
        std::vector<int16_t> ref(pcm.size());
        if (!std::cin.read(reinterpret_cast<char *>(ref.data()), ref.size() * sizeof(int16_t)))
            throw std::runtime_error("short continuous reference");
        for (size_t j = 0; j < pcm.size(); ++j) {
            const int error = std::abs(int(pcm[j]) - int(ref[j]));
            if (error > 1)
                throw std::runtime_error("PCM mismatch at frame " + std::to_string(next + j / 2) + " error " +
                                         std::to_string(error));
            peak = std::max(peak, error);
        }
        next = range.endSample;
    }
    if (next != track.at("frames").get<uint64_t>() || std::cin.peek() != EOF)
        throw std::runtime_error("track length mismatch");
    std::cout << file.string() << " windows=" << windows.size() << " frames=" << next << " peak=" << peak
              << '\n';
}
void compareMix(const std::string &pack, const std::string &scene, size_t window) {
    size_t clipped = 0;
    if (gameplayMixQuantize(50000, clipped) != 32767 || gameplayMixQuantize(-50000, clipped) != -32768 ||
        gameplayMixQuantize(123.4f, clipped) != 123 || clipped != 2)
        throw std::runtime_error("PCM saturation");
    const auto start = std::chrono::steady_clock::now();
    GameplayMixQueue queue(std::filesystem::path("."));
    const GameplayMixQueue::Key key{1, pack, scene, window};
    if (!queue.begin(1))
        throw std::runtime_error("mix session");
    const auto ticket = queue.request(key);
    const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(10);
    auto result = queue.take();
    while (ticket && !result && std::chrono::steady_clock::now() < deadline) {
        std::this_thread::sleep_for(std::chrono::milliseconds(1));
        result = queue.take();
    }
    if (!ticket || !result || result->ticket != ticket || !(result->key == key))
        throw std::runtime_error("missing or stale mix");
    if (!result->window)
        throw std::runtime_error("mix worker: " + result->error);
    const auto &mix = *result->window;
    const auto ms =
        std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
    const auto index = nlohmann::json::parse(std::ifstream("index.json"));
    const auto &bank = index.at("packs").at(pack);
    const auto &levels = bank.at("policy").at("levels").at(scene);
    double sum = 0;
    size_t audible = 0;
    for (double value : levels) {
        sum += value;
        if (value > 0)
            ++audible;
    }
    const auto &range = bank.at("tracks").at(0).at("windows").at(window);
    if (mix.startFrame != range.at("startSample") || mix.endFrame != range.at("endSample") ||
        mix.pcm.size() != 2 * (mix.endFrame - mix.startFrame) || mix.decodedTracks != audible)
        throw std::runtime_error("mix extent or silent track count");
    // Up to one PCM16 unit of error per stem, scaled before quantization.
    const auto limit = std::ceil(
        sum * index.at("masterScale").get<double>() * bank.at("source").at("safetyGain").get<double>() + .01);
    std::vector<int16_t> ref(mix.pcm.size());
    if (!std::cin.read(reinterpret_cast<char *>(ref.data()), ref.size() * sizeof(int16_t)) ||
        std::cin.peek() != EOF)
        throw std::runtime_error("mix reference length");
    int peak = 0;
    for (size_t i = 0; i < ref.size(); ++i)
        peak = std::max(peak, std::abs(int(mix.pcm[i]) - int(ref[i])));
    if (peak > limit)
        throw std::runtime_error("mix mismatch " + std::to_string(peak));
    std::cout << "MIX " << pack << ' ' << scene << " window=" << window << " tracks=" << mix.decodedTracks
              << " peakError=" << peak << " clipped=" << mix.clippedSamples
              << " buffers=" << mix.scratchPeakBytes << " ms=" << ms << '\n';
}
} // namespace
int main(int argc, char **argv) {
    try {
        if ((argc != 3 && argc != 4) || _setmode(_fileno(stdin), _O_BINARY) == -1)
            throw std::runtime_error("expected pack, track and PCM stdin");
        if (argc == 3) {
            compareTrack(argv[1], std::stoi(argv[2]));
        } else
            compareMix(argv[1], argv[2], std::stoul(argv[3]));
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
