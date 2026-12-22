#pragma once
#include "gameplay-mix-window.h"
#include "gameplay-music-wrap.h"
#include <filesystem>
#include <fstream>
// Execute only on the existing mix worker; no device/audio callback.
inline GameplayMixWindow mixGameplayWrapWindow(const std::filesystem::path &dir, const std::string &pack,
                                               const std::string &scene, size_t lastIndex,
                                               const nlohmann::json &index) {
    if (pack != "a" && pack != "b") throw std::invalid_argument("invalid wrap pack");
    if (index.at("version") != 1 || index.at("codec") != "mp3") throw std::runtime_error("invalid index");
    const auto &bank = index.at("packs").at(pack);
    const auto &windows = bank.at("tracks").at(0).at("windows");
    if (!windows.is_array() || windows.empty() || lastIndex != windows.size() - 1)
        throw std::runtime_error("invalid wrap window");
    std::vector<gameplay_wrap::Range> ranges;
    for (const auto &w : windows)
        ranges.push_back({w.at("startSample"), w.at("endSample")});
    const auto &sections = bank.at("source").at("navigation").at("sections");
    if (!sections.is_array() || sections.empty())
        throw std::runtime_error("missing final section");
    const auto &section = sections.back();
    const auto plan = gameplay_wrap::plan(ranges, section.at("start"), section.at("end"));
    GameplayMixWindow result;
    result.startFrame = plan.fadeStart;
    result.endFrame = plan.duration;
    std::vector<int16_t> tail, head;
    tail.reserve(plan.fadeFrames * 2);
    head.reserve(plan.fadeFrames * 2);
    const auto retained = (tail.capacity() + head.capacity()) * sizeof(int16_t);
    // Keep one decoded window alive at a time, even across a short final window.
    bool first = true;
    auto gather = [&](const std::vector<gameplay_wrap::Slice> &spans, std::vector<int16_t> &target) {
        for (const auto &span : spans) {
            auto w = mixGameplayWindow(dir, pack, scene, span.window, index);
            const auto range = ranges.at(span.window);
            if (w.startFrame != range.start || w.endFrame != range.end ||
                w.pcm.size() != (range.end - range.start) * 2)
                throw std::runtime_error("invalid wrap source");
            if (first) {
                result.decodedTracks = w.decodedTracks;
                result.mutedTracks = w.mutedTracks;
                first = false;
            } else if (result.decodedTracks != w.decodedTracks || result.mutedTracks != w.mutedTracks)
                throw std::runtime_error("inconsistent wrap track layout");
            const auto begin = w.pcm.begin() + span.offset * 2;
            target.insert(target.end(), begin, begin + span.frames * 2);
            result.scratchPeakBytes = std::max(result.scratchPeakBytes, retained + w.scratchPeakBytes);
        }
        if (target.size() != plan.fadeFrames * 2)
            throw std::runtime_error("incomplete wrap window");
    };
    gather(plan.tail, tail);
    gather(plan.head, head);
    result.pcm = gameplay_wrap::blend(tail, head);
    result.scratchPeakBytes =
        std::max(result.scratchPeakBytes, retained + result.pcm.capacity() * sizeof(int16_t));
    return result;
}

inline GameplayMixWindow mixGameplayWrapWindow(const std::filesystem::path &dir, const std::string &pack, const std::string &scene, size_t lastIndex) {
    const auto index = loadGameplayMusicIndex(dir);
    return mixGameplayWrapWindow(dir, pack, scene, lastIndex, index);
}
