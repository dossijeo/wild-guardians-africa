#include "defense-sound.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <thread>
#include <unordered_map>
namespace {
constexpr std::array<const char *, 24> names = {{"game_attack_alert",
                                                 "game_attack_over",
                                                 "spirit_power_activate",
                                                 "beast_take_damage",
                                                 "build_place",
                                                 "build_wood",
                                                 "build_stone",
                                                 "build_adobe",
                                                 "build_repair",
                                                 "wall_hit_thorns",
                                                 "wall_hit_wood",
                                                 "wall_hit_stone",
                                                 "wall_hit_adobe",
                                                 "wall_hit_reinforced_adobe",
                                                 "wall_collapse_full",
                                                 "ui_buy",
                                                 "farm_crop_to_crate",
                                                 "eco_crop_sold",
                                                 "farm_crate_move",
                                                 "ui_click",
                                                 "npc_hit",
                                                 "npc_fall",
                                                 "beast_hit_character",
                                                 "game_farmer_hurt"}};
constexpr size_t maxQueue = 16, maxClip = 4u * 1024 * 1024, maxCache = 16u * 1024 * 1024;
constexpr Uint64 ttl = 500, cooldown = 180;
int priority(const std::string &id) {
    if (id == "game_farmer_hurt" || id == "npc_fall" || id == "game_attack_alert")
        return 3;
    if (id == "beast_hit_character" || id == "spirit_power_activate" || id == "game_attack_over")
        return 2;
    return 1;
}
struct Clip {
    SDL_AudioSpec spec{};
    std::vector<Uint8> data;
};
struct Request {
    std::string cue;
    Uint64 deadline;
    uint64_t epoch;
    std::shared_ptr<Clip> clip;
    bool ready = false, cancelled = false;
};
bool defaultLoad(const std::filesystem::path &path, SDL_AudioSpec &spec, std::vector<Uint8> &data) {
    std::error_code ec;
    auto fileSize = std::filesystem::file_size(path, ec);
    if (ec || fileSize > maxClip + 65536u)
        return false;
    Uint8 *bytes = nullptr;
    Uint32 size = 0;
    if (!SDL_LoadWAV(path.u8string().c_str(), &spec, &bytes, &size))
        return false;
    std::unique_ptr<Uint8, decltype(&SDL_free)> owned(bytes, &SDL_free);
    if (size <= maxClip && size)
        data.assign(bytes, bytes + size);
    return !data.empty();
}
} // namespace
struct DefenseSound::Impl {
    Loader loader;
    std::filesystem::path base;
    mutable std::mutex mutex;
    std::condition_variable cv;
    std::deque<std::shared_ptr<Request>> pending, work;
    std::unordered_map<std::string, std::shared_ptr<Clip>> cache;
    std::unordered_map<std::string, Uint64> last;
    std::array<SDL_AudioStream *, 4> streams{};
    std::array<int, 4> streamPriority{};
    std::thread thread;
    bool active = false, paused = false, stop = false, deviceFailed = false;
    float gain = 1;
    uint64_t epoch = 0;
    size_t bytes = 0, played = 0, expired = 0;
    std::vector<std::string> recent;
    explicit Impl(Loader l) : loader(l ? std::move(l) : defaultLoad) {}
    void run() {
        for (;;) {
            std::shared_ptr<Request> r;
            {
                std::unique_lock<std::mutex> lock(mutex);
                cv.wait(lock, [&] { return stop || !work.empty(); });
                if (stop)
                    return;
                r = work.front();
                work.pop_front();
                if (r->epoch != epoch || r->cancelled)
                    continue;
                if (SDL_GetTicks() >= r->deadline) {
                    r->ready = true;
                    continue;
                }
                auto it = cache.find(r->cue);
                if (it != cache.end()) {
                    r->clip = it->second;
                    r->ready = true;
                    continue;
                }
            }
            auto clip = std::make_shared<Clip>();
            bool ok = false;
            try {
                const auto file = r->cue == "ui_click" ? base / "media" / "click.wav"
                                                       : base / "defense" / (r->cue + ".wav");
                ok = loader(file, clip->spec, clip->data) && !clip->data.empty() &&
                     clip->data.size() <= maxClip;
            } catch (...) {
                ok = false;
            }
            {
                std::lock_guard<std::mutex> lock(mutex);
                if (stop || r->epoch != epoch || r->cancelled)
                    continue;
                if (ok) {
                    if (clip->data.size() <= maxCache - bytes) {
                        cache.emplace(r->cue, clip);
                        bytes += clip->data.size();
                    }
                    r->clip = std::move(clip);
                }
                r->ready = true;
            }
        }
    }
    void resetQueues() {
        std::lock_guard<std::mutex> lock(mutex);
        ++epoch;
        pending.clear();
        work.clear();
        last.clear();
    }
    void clearStreams() {
        streamPriority.fill(0);
        for (auto &s : streams) {
            if (s)
                SDL_DestroyAudioStream(s);
            s = nullptr;
        }
    }
};
DefenseSound::DefenseSound(Loader loader) : impl(std::make_unique<Impl>(std::move(loader))) {}
DefenseSound::~DefenseSound() { shutdown(); }
void DefenseSound::open(float gain) {
    auto &p = *impl;
    p.gain = std::isfinite(gain) ? std::clamp(gain, 0.f, 1.f) : 0.f;
    if (!p.active) {
        if (!p.thread.joinable()) {
            const char *b = SDL_GetBasePath();
            p.base = b ? std::filesystem::u8path(b) : std::filesystem::path{};
            p.stop = false;
            try {
                p.thread = std::thread([&p] { p.run(); });
            } catch (const std::exception &e) {
                SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Effect reader unavailable: %s", e.what());
                return;
            }
        }
        p.played = p.expired = 0;
        p.recent.clear();
        p.deviceFailed = false;
        p.active = true;
    }
    for (auto *s : p.streams)
        if (s)
            SDL_SetAudioStreamGain(s, p.gain);
}
bool DefenseSound::play(const std::string &cue) {
    auto &p = *impl;
    if (!p.active || p.paused || p.deviceFailed || p.gain <= 0 ||
        std::none_of(names.begin(), names.end(), [&](const char *n) { return cue == n; }))
        return false;
    auto now = SDL_GetTicks();
    std::lock_guard<std::mutex> lock(p.mutex);
    auto it = p.last.find(cue);
    if (it != p.last.end() && now - it->second < cooldown)
        return false;
    if (p.pending.size() >= maxQueue || p.work.size() >= maxQueue) {
        auto victim = std::min_element(p.pending.begin(), p.pending.end(), [](const auto &a, const auto &b) {
            return priority(a->cue) < priority(b->cue);
        });
        if (victim == p.pending.end() || priority((*victim)->cue) >= priority(cue))
            return false;
        auto old = *victim;
        old->cancelled = true;
        p.pending.erase(victim);
        p.work.erase(std::remove(p.work.begin(), p.work.end(), old), p.work.end());
        if (p.pending.size() >= maxQueue || p.work.size() >= maxQueue)
            return false;
    }
    auto r = std::make_shared<Request>(Request{cue, now + ttl, p.epoch, {}, false, false});
    p.last[cue] = now;
    p.pending.push_back(r);
    p.work.push_back(r);
    p.cv.notify_one();
    return true;
}
void DefenseSound::pump() {
    auto &p = *impl;
    if (!p.active || p.paused)
        return;
    for (;;) {
        std::shared_ptr<Request> r;
        {
            std::lock_guard<std::mutex> lock(p.mutex);
            if (p.pending.empty())
                break;
            r = p.pending.front();
            if (SDL_GetTicks() >= r->deadline) {
                r->cancelled = true;
                p.work.erase(std::remove(p.work.begin(), p.work.end(), r), p.work.end());
                p.pending.pop_front();
                ++p.expired;
                continue;
            }
            if (!r->ready)
                break;
            p.pending.pop_front();
        }
        if (!r->clip) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Effect load failed: %s", r->cue.c_str());
            continue;
        }
        if (p.deviceFailed)
            continue;
        size_t slot = p.streams.size();
        for (size_t i = 0; i < p.streams.size(); ++i)
            if (!p.streams[i] || SDL_GetAudioStreamQueued(p.streams[i]) <= 0) {
                slot = i;
                break;
            }
        if (slot == p.streams.size()) {
            int lowest = priority(r->cue);
            for (size_t i = 0; i < p.streams.size(); ++i)
                if (p.streamPriority[i] < lowest) {
                    lowest = p.streamPriority[i];
                    slot = i;
                }
            // An urgent worker alert may replace an equally ranked earlier voice.
            if (slot == p.streams.size() && r->cue == "game_farmer_hurt")
                for (size_t i = 0; i < p.streams.size(); ++i)
                    if (p.streamPriority[i] == 3) {
                        slot = i;
                        break;
                    }
        }
        if (slot == p.streams.size())
            continue;
        auto &stream = p.streams[slot];
        if (stream) {
            SDL_DestroyAudioStream(stream);
            stream = nullptr;
        }
        stream =
            SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &r->clip->spec, nullptr, nullptr);
        if (!stream) {
            p.deviceFailed = true;
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Defense audio unavailable: %s", SDL_GetError());
            continue;
        }
        SDL_SetAudioStreamGain(stream, p.gain);
        if (!SDL_PutAudioStreamData(stream, r->clip->data.data(), int(r->clip->data.size())) ||
            !SDL_ResumeAudioStreamDevice(stream)) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Defense audio playback failed: %s", SDL_GetError());
            SDL_DestroyAudioStream(stream);
            stream = nullptr;
            p.streamPriority[slot] = 0;
            continue;
        }
        p.streamPriority[slot] = priority(r->cue);
        ++p.played;
        if (p.recent.size() == 16)
            p.recent.erase(p.recent.begin());
        p.recent.push_back(r->cue);
    }
}
void DefenseSound::suspend(bool paused) {
    auto &p = *impl;
    if (p.paused == paused)
        return;
    p.paused = paused;
    if (paused)
        p.resetQueues();
    for (auto *s : p.streams)
        if (s) {
            if (paused)
                SDL_PauseAudioStreamDevice(s);
            else
                SDL_ResumeAudioStreamDevice(s);
        }
}
void DefenseSound::close() {
    auto &p = *impl;
    if (!p.active)
        return;
    p.active = false;
    p.resetQueues();
    p.clearStreams();
    {
        std::lock_guard<std::mutex> lock(p.mutex);
        p.cache.clear();
        p.bytes = 0;
    }
    p.paused = false;
    p.deviceFailed = false;
}
void DefenseSound::shutdown() {
    auto &p = *impl;
    close();
    {
        std::lock_guard<std::mutex> lock(p.mutex);
        p.stop = true;
        ++p.epoch;
        p.pending.clear();
        p.work.clear();
    }
    p.cv.notify_one();
    if (p.thread.joinable())
        p.thread.join();
}
DefenseSound::Stats DefenseSound::stats() const {
    auto &p = *impl;
    std::lock_guard<std::mutex> lock(p.mutex);
    return {p.pending.size(), p.bytes, p.played, p.expired, p.recent};
}
