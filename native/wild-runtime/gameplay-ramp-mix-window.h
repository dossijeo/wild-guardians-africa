#pragma once
#include "gameplay-mix-window.h"
#include "gameplay-scene-ramp.h"
#include <array>
#include <bitset>
#include <functional>
#include <limits>
#include <optional>
// Worker only. Clock is presentation frames, not the position in the file;
// pass the returned plan into the next contiguous window. No existing APIs change.
struct GameplayRampWindow {
    GameplayMixWindow audio;
    gameplay_scene::RampPlan plan;
    std::bitset<gameplay_scene::tracks> decoded{};
};
using GameplayStemDecoder =
    std::function<std::vector<int16_t>(const std::filesystem::path &, const music_window::Range &)>;
inline GameplayRampWindow mixGameplayRampWindow(const std::filesystem::path &dir, const std::string &pack,
                                                size_t window, const nlohmann::json &index,
                                                gameplay_scene::RampPlan plan, uint64_t clockStart,
                                                const GameplayStemDecoder &decode, uint64_t offset = 0,
                                                std::optional<uint64_t> count = {}) {
    if ((pack != "a" && pack != "b") || !decode)
        throw std::invalid_argument("invalid ramp selection");
    if (index.at("version") != 1 || index.at("codec") != "opus-wrs")
        throw std::runtime_error("invalid index");
    const auto &bank = index.at("packs").at(pack);
    const auto &tracks = bank.at("tracks");
    if (!tracks.is_array() || tracks.size() != gameplay_scene::tracks)
        throw std::runtime_error("invalid stem layout");
    const double master = index.at("masterScale"), safety = bank.at("source").at("safetyGain");
    if (!std::isfinite(master) || !std::isfinite(safety) || master < 0 || safety < 0 || master > 1 ||
        safety > 1)
        throw std::runtime_error("invalid music gain");
    std::array<music_window::Range, gameplay_scene::tracks> ranges;
    uint64_t start = 0, end = 0;
    for (size_t i = 0; i < gameplay_scene::tracks; ++i) {
        const auto &t = tracks.at(i);
        const std::string id = "s" + std::to_string(i), expected = pack + ".wrs";
        if (t.at("id") != id || t.at("file") != expected)
            throw std::runtime_error("invalid stem path");
        const auto &windows = t.at("windows");
        if (!windows.is_array() || window >= windows.size())
            throw std::runtime_error("window unavailable");
        const auto &w = windows.at(window);
        ranges[i] = {w.at("startByte"), w.at("endByte"), w.at("firstSample"), w.at("startSample"),
                     w.at("endSample"), i, window, w.at("decodedSamples")};
        if (i == 0) {
            start = ranges[i].startSample;
            end = ranges[i].endSample;
            if (end <= start || end - start > 48000u * 7)
                throw std::runtime_error("invalid frame range");
        } else if (ranges[i].startSample != start || ranges[i].endSample != end)
            throw std::runtime_error("misaligned stems");
    }
    // Decode whole Opus windows for preroll, but advance only the samples heard.
    const auto decodedFrames = end - start;
    if (offset >= decodedFrames || (count && (!*count || *count > decodedFrames - offset)))
        throw std::invalid_argument("invalid ramp slice");
    const auto frames = count.value_or(decodedFrames - offset);
    start += offset;
    end = start + frames;
    if (clockStart > std::numeric_limits<uint64_t>::max() - frames)
        throw std::overflow_error("music clock overflow");
    std::vector<float> accum(size_t(frames) * 2, 0.f);
    GameplayMixWindow out;
    std::bitset<gameplay_scene::tracks> decoded;
    out.startFrame = start;
    out.endFrame = end;
    for (size_t i = 0; i < gameplay_scene::tracks; ++i) {
        auto probe = plan;
        bool audible = false;
        for (uint64_t f = 0; f < frames; ++f) {
            double t = double(clockStart + f) / 48000.;
            probe.advance(t);
            if (probe.value(i, t) > 0) {
                audible = true;
                break;
            }
        }
        if (!audible) {
            if (i + 1 == gameplay_scene::tracks)
                plan = std::move(probe);
            ++out.mutedTracks;
            continue;
        }
        auto pcm = decode(dir / std::filesystem::u8path(pack + ".wrs"), ranges[i]);
        decoded.set(i);
        ++out.decodedTracks;
        if (pcm.size() != decodedFrames * 2)
            throw std::runtime_error("wrong decoded frames");
        out.scratchPeakBytes = std::max(out.scratchPeakBytes,
                                        accum.capacity() * sizeof(float) + pcm.capacity() * sizeof(int16_t));
        auto curve = plan;
        for (uint64_t f = 0; f < frames; ++f) {
            const double t = double(clockStart + f) / 48000.;
            curve.advance(t);
            const float gain = float(master * safety * curve.value(i, t));
            accum[size_t(f) * 2] += float(pcm[size_t(offset + f) * 2]) * gain;
            accum[size_t(f) * 2 + 1] += float(pcm[size_t(offset + f) * 2 + 1]) * gain;
        }
        // Keep the sample-accurate schedule even for transitions inside this window.
        if (i + 1 == gameplay_scene::tracks)
            plan = std::move(curve);
    }
    out.pcm.resize(accum.size());
    out.scratchPeakBytes = std::max(out.scratchPeakBytes,
                                    accum.capacity() * sizeof(float) + out.pcm.capacity() * sizeof(int16_t));
    for (size_t i = 0; i < accum.size(); ++i) {
        out.peakBeforeClip = std::max(out.peakBeforeClip, std::abs(double(accum[i])));
        out.pcm[i] = gameplayMixQuantize(accum[i], out.clippedSamples);
    }

    return {std::move(out), std::move(plan), decoded};
}
inline GameplayRampWindow mixGameplayRampWindow(const std::filesystem::path &dir, const std::string &pack,
                                                size_t window, const nlohmann::json &index,
                                                gameplay_scene::RampPlan plan, uint64_t clockStart) {
    return mixGameplayRampWindow(
        dir, pack, window, index, std::move(plan), clockStart,
        [](const auto &path, const auto &range) { return music_window::decode(path, range); });
}
