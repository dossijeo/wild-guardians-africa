#pragma once
#include <array>
#include <cmath>
#include <cstdint>
#include <map>
#include <string>

namespace wild::field {
struct Sound {
    const char *file, *event;
    char family;
    float gain;
};
inline constexpr std::array<Sound, 7> sounds = {{
#define WILD_FIELD_SOUND(name, event, family, gain) {name ".opus", event, family, gain},
#include "field-sounds.inc"
#undef WILD_FIELD_SOUND
}};
inline constexpr size_t maxWorkers = 32;
struct Marker {
    bool pending = false, sent = false;
    uint64_t deadline = 0;
    float attenuation = 1;
};
struct Entry {
    std::string task, target;
    uint64_t gen;
    char family = 'w';
    bool canRequested = false;
    float canAttenuation = 1;
    std::array<Marker, sounds.size()> markers{};
};
using Tasks = std::map<std::string, Entry>;

inline float attenuation(double x, double z, double listenerX, double listenerZ) {
    if (!std::isfinite(x) || !std::isfinite(z) || !std::isfinite(listenerX) || !std::isfinite(listenerZ))
        return 0.f;
    const double d = std::hypot(x - listenerX, z - listenerZ) / 24.;
    return float(1. / (1. + d * d));
}

// A task owns every voice it starts. A delayed stop cannot retire its replacement.
// The returned pointer is borrowed only until the next mutation of tasks.
struct Change {
    uint64_t retired = 0;
    Entry *entry = nullptr;
    int sound = -1;
    explicit operator bool() const { return retired || entry; }
};
inline Change accept(Tasks &tasks, uint64_t &generation, bool paused, const std::string &kind,
                     const std::string &worker, const std::string &task, const std::string &target, float factor) {
    if (!std::isfinite(factor) || factor < 0.f || factor > 1.f || worker.empty() || task.empty() ||
        target.empty() || worker.size() > 128 || task.size() > 128 || target.size() > 128)
        return {};
    const bool start = kind == "can-start" || kind == "plant-start" || kind == "contact-start";
    const bool finish = kind == "can-stop" || kind == "plant-stop" || kind == "contact-stop";
    char family = 0;
    int sound = -1;
    if (start || finish)
        family = kind.compare(0, 4, "can-") == 0 ? 'w' : kind[0] == 'p' ? 'p' : 'c';
    else
        for (size_t i = 1; i < sounds.size(); ++i)
            if (kind == sounds[i].event) {
                family = sounds[i].family;
                sound = int(i);
                break;
            }
    if (!family)
        return {};
    const auto key = std::string(1, family) + worker;
    auto it = tasks.find(key);
    bool same = it != tasks.end() && it->second.task == task && it->second.target == target;
    if (start) {
        if (same || (it == tasks.end() && tasks.size() >= maxWorkers))
            return {};
        const auto old = it == tasks.end() ? 0 : it->second.gen;
        auto &entry = tasks[key];
        entry = Entry{task, target, ++generation};
        entry.family = family;
        entry.canAttenuation = factor;
        return {old, &entry, family == 'w' && !paused ? 0 : -1};
    }
    if (!same)
        return {};
    if (finish) {
        auto old = it->second.gen;
        tasks.erase(it);
        return {old};
    }
    if (paused || sound <= 0 || it->second.markers[sound].sent)
        return {};
    it->second.markers[sound].sent = true;
    return {0, &it->second, sound};
}
inline void suspend(Tasks &tasks, uint64_t &generation) {
    for (auto &item : tasks) {
        auto &entry = item.second;
        entry.gen = ++generation;
        entry.canRequested = false;
        for (auto &marker : entry.markers)
            marker.pending = false;
        if (entry.family == 'w')
            entry.markers[1].sent = true;
    }
}
} // namespace wild::field
