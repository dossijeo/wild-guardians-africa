#pragma once
#include "audio/score-window.h"
#include <json.hpp>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <limits>
#include <string>
#include <vector>

// CPU worker only. Never called by SDL's audio callback.
inline int16_t gameplayMixQuantize(float v, size_t &clipped) {
    if (!std::isfinite(v))
        throw std::runtime_error("nonfinite mix");
    if (v > 32767 || v < -32768)
        ++clipped;
    return int16_t(std::lround(std::clamp(double(v), -32768., 32767.)));
}
struct GameplayMixWindow {
    std::vector<int16_t> pcm;
    uint64_t startFrame = 0, endFrame = 0;
    size_t decodedTracks = 0, mutedTracks = 0, scratchPeakBytes = 0, clippedSamples = 0;
    double peakBeforeClip = 0;
};
inline nlohmann::json loadGameplayMusicIndex(const std::filesystem::path &directory) {
    const auto indexPath = directory / "index.json";
    auto input = wild::resource::locate(indexPath).stream(true);
    if (input && input.tellg() > 4u * 1024 * 1024)
        throw std::runtime_error("index too large");
    input.seekg(0);
    if (!input) throw std::runtime_error("index unavailable");
    auto index = nlohmann::json::parse(input);
    if (index.at("version") != 1 || index.at("codec") != "opus-wrs")
        throw std::runtime_error("invalid index");
    return index;
}
inline GameplayMixWindow mixGameplayWindow(const std::filesystem::path &directory, const std::string &pack,
                                           const std::string &scene, size_t window,
                                           const nlohmann::json &index) {
    if ((pack != "a" && pack != "b") || (scene != "day" && scene != "night" && scene != "attack"))
        throw std::invalid_argument("invalid music selection");
    if (index.at("version") != 1 || index.at("codec") != "opus-wrs")
        throw std::runtime_error("invalid index");
    const auto &bank = index.at("packs").at(pack);
    const auto &tracks = bank.at("tracks");
    const auto &levels = bank.at("policy").at("levels").at(scene);
    if (!tracks.is_array() || tracks.size() != 10 || !levels.is_array() || levels.size() != 10)
        throw std::runtime_error("invalid stem layout");
    const double master = index.at("masterScale"), safety = bank.at("source").at("safetyGain");
    if (!std::isfinite(master) || !std::isfinite(safety) || master < 0 || safety < 0 || master > 1 ||
        safety > 1)
        throw std::runtime_error("invalid music gain");
    std::vector<float> accum;
    GameplayMixWindow out;
    for (size_t i = 0; i < 10; i++) {
        const auto &t = tracks.at(i);
        const std::string id = "s" + std::to_string(i), expected = pack + ".wrs";
        if (t.at("id") != id || t.at("file") != expected)
            throw std::runtime_error("invalid stem path");
        const double level = levels.at(i);
        if (!std::isfinite(level) || level < 0 || level > 1)
            throw std::runtime_error("invalid stem gain");
        const auto &windows = t.at("windows");
        if (!windows.is_array() || window >= windows.size())
            throw std::runtime_error("window unavailable");
        const auto &w = windows.at(window);
        music_window::Range range{w.at("startByte"), w.at("endByte"), w.at("firstSample"),
                                  w.at("startSample"), w.at("endSample"), i, window, w.at("decodedSamples")};
        if (i == 0) {
            out.startFrame = range.startSample;
            out.endFrame = range.endSample;
            if (out.endFrame <= out.startFrame || out.endFrame - out.startFrame > 48000u * 7)
                throw std::runtime_error("invalid frame range");
            accum.assign(size_t(out.endFrame - out.startFrame) * 2, 0.f);
        } else if (range.startSample != out.startFrame || range.endSample != out.endFrame)
            throw std::runtime_error("misaligned stems");
        if (level == 0) {
            ++out.mutedTracks;
            continue;
        }
        ++out.decodedTracks;
        auto pcm = music_window::decode(directory / std::filesystem::u8path(expected), range);
        if (pcm.size() != accum.size())
            throw std::runtime_error("wrong decoded frames");
        out.scratchPeakBytes = std::max(out.scratchPeakBytes,
                                        accum.capacity() * sizeof(float) + pcm.capacity() * sizeof(int16_t));
        const float gain = float(master * safety * level);
        for (size_t n = 0; n < accum.size(); n++)
            accum[n] += float(pcm[n]) * gain;
    }
    out.pcm.resize(accum.size());
    out.scratchPeakBytes = std::max(out.scratchPeakBytes,
                                    accum.capacity() * sizeof(float) + out.pcm.capacity() * sizeof(int16_t));
    for (size_t i = 0; i < accum.size(); i++) {
        const double v = accum[i];
        out.peakBeforeClip = std::max(out.peakBeforeClip, std::abs(v));
        out.pcm[i] = gameplayMixQuantize(accum[i], out.clippedSamples);
    }
    return out;
}

// Compatibility entry point: independent tools still load and validate on each call.
inline GameplayMixWindow mixGameplayWindow(const std::filesystem::path &dir, const std::string &pack, const std::string &scene, size_t window) {
    const auto index = loadGameplayMusicIndex(dir);
    return mixGameplayWindow(dir, pack, scene, window, index);
}
