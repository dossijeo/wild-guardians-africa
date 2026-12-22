#include "water-sound.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <condition_variable>
#include <map>
#include <mutex>
#include <thread>

namespace {
constexpr size_t maxClip = 4u * 1024 * 1024, maxCache = 8u * 1024 * 1024, maxWorkers = 32;
constexpr std::array<const char *, 4> names = {
    {"farm_watering_can.wav", "farm_water_soil.wav", "farm_sow.wav", "farm_seeds_drop.wav"}};
struct Clip {
    SDL_AudioSpec spec{};
    std::vector<Uint8> data;
};
bool loadWav(const std::filesystem::path &path, SDL_AudioSpec &spec, std::vector<Uint8> &out) {
    std::error_code ec;
    auto n = std::filesystem::file_size(path, ec);
    if (ec || n > maxClip + 65536)
        return false;
    Uint8 *bytes = nullptr;
    Uint32 size = 0;
    if (!SDL_LoadWAV(path.u8string().c_str(), &spec, &bytes, &size))
        return false;
    std::unique_ptr<Uint8, decltype(&SDL_free)> owner(bytes, &SDL_free);
    if (!size || size > maxClip)
        return false;
    out.assign(bytes, bytes + size);
    return true;
}
struct Entry {
    std::string task, target;
    uint64_t gen;
    bool canRequested = false, soilPending = false, soilSent = false;
    Uint64 soilDeadline = 0;
    float canAttenuation = 1, soilAttenuation = 1;
    bool plant = false, sowPending = false, sowSent = false, seedsPending = false, seedsSent = false;
    Uint64 sowDeadline = 0, seedsDeadline = 0;
    float sowAttenuation = 1, seedsAttenuation = 1;
};
struct Voice {
    uint64_t gen = 0;
    SDL_AudioStream *can = nullptr, *soil = nullptr;
    float canAttenuation = 1, soilAttenuation = 1;
    SDL_AudioStream *sow = nullptr, *seeds = nullptr;
    float sowAttenuation = 1, seedsAttenuation = 1;
};
void destroy(Voice &v) {
    if (v.can)
        SDL_DestroyAudioStream(v.can);
    if (v.soil)
        SDL_DestroyAudioStream(v.soil);
    if (v.sow)
        SDL_DestroyAudioStream(v.sow);
    if (v.seeds)
        SDL_DestroyAudioStream(v.seeds);
    v.can = v.soil = nullptr;
    v.sow = v.seeds = nullptr;
}
} // namespace
struct WaterSound::Impl {
    Loader loader;
    std::filesystem::path base;
    mutable std::mutex mu;
    std::condition_variable cv;
    std::map<std::string, Entry> desired;
    std::array<std::shared_ptr<Clip>, 4> clips{};
    std::array<bool, 4> wanted{}, loading{}, failed{};
    std::thread reader, audio;
    bool active = false, paused = false, stop = false;
    float gain = 1;
    uint64_t generation = 0, epoch = 0, revision = 0;
    size_t canStarted = 0, soilStarted = 0, discarded = 0, voiceCount = 0;
    size_t sowStarted = 0, seedsStarted = 0;
    float lastCanGain = -1, lastSoilGain = -1;
    float lastSowGain = -1, lastSeedsGain = -1;
    explicit Impl(Loader l) : loader(l ? std::move(l) : loadWav) {}
    void readLoop() {
        for (;;) {
            int which = -1;
            uint64_t token = 0;
            std::filesystem::path folder;
            {
                std::unique_lock<std::mutex> l(mu);
                cv.wait(l, [&] {
                    if (stop)
                        return true;
                    for (size_t i = 0; i < clips.size(); ++i)
                        if (wanted[i] && !loading[i] && !clips[i] && !failed[i])
                            return true;
                    return false;
                });
                if (stop)
                    return;
                for (int i = 0; i < 4; i++)
                    if (wanted[i] && !loading[i] && !clips[i] && !failed[i]) {
                        which = i;
                        loading[i] = true;
                        break;
                    }
                token = epoch;
                folder = base;
            }
            auto clip = std::make_shared<Clip>();
            bool ok = false;
            try {
                ok = loader(folder / "defense" / names[which], clip->spec, clip->data) &&
                     !clip->data.empty() && clip->data.size() <= maxClip;
            } catch (...) {
                ok = false;
            }
            {
                std::lock_guard<std::mutex> l(mu);
                loading[which] = false;
                if (!stop && token == epoch) {
                    size_t resident = 0;
                    for (auto &c : clips)
                        if (c)
                            resident += c->data.size();
                    if (ok && clip->data.size() <= maxCache - resident)
                        clips[which] = std::move(clip);
                    else
                        failed[which] = true;
                } else
                    ++discarded;
                ++revision;
            }
            cv.notify_all();
        }
    }
    bool current(const std::string &id, uint64_t gen) {
        auto i = desired.find(id);
        return active && !paused && i != desired.end() && i->second.gen == gen;
    }
    void audioLoop() {
        std::map<std::string, Voice> voices;
        float priorGain = -1;
        uint64_t observed = 0;
        struct Job {
            std::string worker;
            uint64_t gen;
            int kind;
            std::shared_ptr<Clip> clip;
            float attenuation;
        };
        for (;;) {
            std::vector<Job> jobs;
            std::map<std::string, uint64_t> live;
            float nextGain = 0;
            {
                std::unique_lock<std::mutex> l(mu);
                cv.wait(l, [&] { return stop || revision != observed; });
                if (stop)
                    break;
                observed = revision;
                nextGain = gain;
                if (active && !paused)
                    for (auto &p : desired) {
                        auto &e = p.second;
                        live[p.first] = e.gen;
                        if (!e.plant && !e.canRequested && clips[0]) {
                            e.canRequested = true;
                            jobs.push_back({p.first, e.gen, 0, clips[0], e.canAttenuation});
                        }
                        if (e.soilPending && SDL_GetTicks() >= e.soilDeadline) {
                            e.soilPending = false;
                            ++discarded;
                        }
                        if (e.soilPending && clips[1]) {
                            e.soilPending = false;
                            jobs.push_back({p.first, e.gen, 1, clips[1], e.soilAttenuation});
                        }
                        if (e.sowPending && SDL_GetTicks() >= e.sowDeadline) {
                            e.sowPending = false;
                            ++discarded;
                        }
                        if (e.seedsPending && SDL_GetTicks() >= e.seedsDeadline) {
                            e.seedsPending = false;
                            ++discarded;
                        }
                        if (e.sowPending && clips[2]) {
                            e.sowPending = false;
                            jobs.push_back({p.first, e.gen, 2, clips[2], e.sowAttenuation});
                        }
                        if (e.seedsPending && clips[3]) {
                            e.seedsPending = false;
                            jobs.push_back({p.first, e.gen, 3, clips[3], e.seedsAttenuation});
                        }
                    }
            }
            for (auto it = voices.begin(); it != voices.end();) {
                auto k = live.find(it->first);
                if (k == live.end() || k->second != it->second.gen) {
                    destroy(it->second);
                    it = voices.erase(it);
                } else
                    ++it;
            }
            if (priorGain != nextGain) {
                for (auto &p : voices) {
                    if (p.second.can)
                        SDL_SetAudioStreamGain(p.second.can, nextGain * .35f * p.second.canAttenuation);
                    if (p.second.soil)
                        SDL_SetAudioStreamGain(p.second.soil, nextGain * .16f * p.second.soilAttenuation);
                    if (p.second.sow)
                        SDL_SetAudioStreamGain(p.second.sow, nextGain * .35f * p.second.sowAttenuation);
                    if (p.second.seeds)
                        SDL_SetAudioStreamGain(p.second.seeds, nextGain * .12f * p.second.seedsAttenuation);
                }
                priorGain = nextGain;
            }
            for (auto &job : jobs) {
                {
                    std::lock_guard<std::mutex> l(mu);
                    if (!current(job.worker, job.gen)) {
                        ++discarded;
                        continue;
                    }
                }
                auto *stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &job.clip->spec,
                                                         nullptr, nullptr);
                if (!stream)
                    continue;
                const float factors[] = {.35f, .16f, .35f, .12f};
                const float voiceGain = nextGain * factors[job.kind] * job.attenuation;
                SDL_SetAudioStreamGain(stream, voiceGain);
                bool ok = SDL_PutAudioStreamData(stream, job.clip->data.data(), int(job.clip->data.size()));
                {
                    std::lock_guard<std::mutex> l(mu);
                    if (!current(job.worker, job.gen))
                        ok = false;
                }
                if (ok)
                    ok = SDL_ResumeAudioStreamDevice(stream);
                {
                    std::lock_guard<std::mutex> l(mu);
                    if (!current(job.worker, job.gen))
                        ok = false;
                }
                if (!ok) {
                    SDL_DestroyAudioStream(stream);
                    continue;
                }
                auto &v = voices[job.worker];
                v.gen = job.gen;
                auto *&slot = job.kind == 0   ? v.can
                              : job.kind == 1 ? v.soil
                              : job.kind == 2 ? v.sow
                                              : v.seeds;
                if (slot)
                    SDL_DestroyAudioStream(slot);
                slot = stream;
                if (job.kind == 0)
                    v.canAttenuation = job.attenuation;
                else if (job.kind == 1)
                    v.soilAttenuation = job.attenuation;
                else if (job.kind == 2)
                    v.sowAttenuation = job.attenuation;
                else
                    v.seedsAttenuation = job.attenuation;
                {
                    std::lock_guard<std::mutex> l(mu);
                    if (job.kind == 0) {
                        ++canStarted;
                        lastCanGain = SDL_GetAudioStreamGain(stream);
                    } else if (job.kind == 1) {
                        ++soilStarted;
                        lastSoilGain = SDL_GetAudioStreamGain(stream);
                    } else if (job.kind == 2) {
                        ++sowStarted;
                        lastSowGain = SDL_GetAudioStreamGain(stream);
                    } else {
                        ++seedsStarted;
                        lastSeedsGain = SDL_GetAudioStreamGain(stream);
                    }
                }
            }
            {
                std::lock_guard<std::mutex> l(mu);
                voiceCount = 0;
                for (auto &p : voices)
                    voiceCount += (p.second.can ? 1 : 0) + (p.second.soil ? 1 : 0) + (p.second.sow ? 1 : 0) +
                                  (p.second.seeds ? 1 : 0);
            }
        }
        for (auto &p : voices)
            destroy(p.second);
        {
            std::lock_guard<std::mutex> l(mu);
            voiceCount = 0;
        }
    }
};
WaterSound::WaterSound(Loader l) : impl(std::make_unique<Impl>(std::move(l))) {}
WaterSound::~WaterSound() {
    shutdown();
    auto &p = *impl;
    {
        std::lock_guard<std::mutex> l(p.mu);
        p.stop = true;
    }
    p.cv.notify_all();
    if (p.reader.joinable())
        p.reader.join();
    if (p.audio.joinable())
        p.audio.join();
}
void WaterSound::open(float gain) {
    auto &p = *impl;
    std::lock_guard<std::mutex> l(p.mu);
    p.gain = std::isfinite(gain) ? std::clamp(gain, 0.f, 1.f) : 0.f;
    if (p.active) {
        ++p.revision;
        p.cv.notify_all();
        return;
    }
    const char *path = SDL_GetBasePath();
    if (!path) {
        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Water audio: missing application path");
        return;
    }
    p.base = std::filesystem::u8path(path);
    p.stop = false;
    p.paused = false;
    p.active = true;
    ++p.epoch;
    if (!p.reader.joinable())
        p.reader = std::thread([&p] { p.readLoop(); });
    if (!p.audio.joinable())
        p.audio = std::thread([&p] { p.audioLoop(); });
    ++p.revision;
    p.cv.notify_all();
}
bool WaterSound::play(const std::string &kind, const std::string &worker, const std::string &task,
                      const std::string &target, float attenuation) {
    auto &p = *impl;
    if (!std::isfinite(attenuation) || attenuation < 0.f || attenuation > 1.f)
        return false;
    if (worker.empty() || task.empty() || target.empty() || worker.size() > 128 || task.size() > 128 ||
        target.size() > 128)
        return false;
    std::lock_guard<std::mutex> l(p.mu);
    if (!p.active)
        return false;
    const bool planting =
        kind == "plant-start" || kind == "plant-stop" || kind == "farm_sow" || kind == "farm_seeds_drop";
    const bool watering = kind == "can-start" || kind == "can-stop" || kind == "soil";
    if (!planting && !watering)
        return false;
    const std::string key = std::string(1, planting ? 'p' : 'w') + worker;
    auto it = p.desired.find(key);
    if (kind == "can-stop" || kind == "plant-stop") {
        if (it == p.desired.end() || it->second.task != task || it->second.target != target)
            return false;
        p.desired.erase(it);
        ++p.revision;
        p.cv.notify_all();
        return true;
    }
    if (kind == "can-start" || kind == "plant-start") {
        if (it != p.desired.end() && it->second.task == task && it->second.target == target)
            return false;
        if (it == p.desired.end() && p.desired.size() >= maxWorkers)
            return false;
        p.desired[key] = Entry{task, target, ++p.generation};
        p.desired[key].plant = planting;
        p.desired[key].canAttenuation = attenuation;
        if (watering)
            p.wanted[0] = !p.paused;
        ++p.revision;
        p.cv.notify_all();
        return true;
    }
    if (kind == "soil" && !p.paused && it != p.desired.end() && it->second.task == task &&
        it->second.target == target && !it->second.soilSent) {
        it->second.soilAttenuation = attenuation;
        it->second.soilSent = true;
        it->second.soilPending = true;
        it->second.soilDeadline = SDL_GetTicks() + 250;
        p.wanted[1] = true;
        ++p.revision;
        p.cv.notify_all();
        return true;
    }
    if (planting && !p.paused && it != p.desired.end() && it->second.task == task &&
        it->second.target == target) {
        auto &e = it->second;
        if (kind == "farm_sow" && !e.sowSent) {
            e.sowSent = true;
            e.sowPending = true;
            e.sowDeadline = SDL_GetTicks() + 250;
            e.sowAttenuation = attenuation;
            p.wanted[2] = true;
            ++p.revision;
            p.cv.notify_all();
            return true;
        }
        if (kind == "farm_seeds_drop" && !e.seedsSent) {
            e.seedsSent = true;
            e.seedsPending = true;
            e.seedsDeadline = SDL_GetTicks() + 250;
            e.seedsAttenuation = attenuation;
            p.wanted[3] = true;
            ++p.revision;
            p.cv.notify_all();
            return true;
        }
    }
    return false;
}
void WaterSound::suspend(bool paused) {
    auto &p = *impl;
    std::lock_guard<std::mutex> l(p.mu);
    if (!p.active || p.paused == paused)
        return;
    p.paused = paused;
    // Keep confirmed identities through a local pause. Revalidate each voice on wake.
    if (paused) {
        ++p.epoch;
        p.wanted = {};
        for (auto &item : p.desired) {
            auto &e = item.second;
            e.gen = ++p.generation;
            e.canRequested = false;
            e.soilPending = false;
            e.soilSent = true;
            e.sowPending = false;
            e.seedsPending = false;
        }
    } else {
        p.wanted[0] = false;
        for (const auto &item : p.desired)
            if (!item.second.plant) {
                p.wanted[0] = true;
                break;
            }
    }
    ++p.revision;
    p.cv.notify_all();
}
void WaterSound::shutdown() {
    auto &p = *impl;
    {
        std::lock_guard<std::mutex> l(p.mu);
        p.active = false;
        p.paused = false;
        p.desired.clear();
        ++p.epoch;
        p.clips = {};
        p.wanted = {};
        p.failed = {};
        ++p.revision;
    }
    p.cv.notify_all();
}
WaterSound::Stats WaterSound::stats() const {
    auto &p = *impl;
    std::lock_guard<std::mutex> l(p.mu);
    size_t bytes = 0;
    for (auto &c : p.clips)
        if (c)
            bytes += c->data.size();
    return {p.desired.size(), p.canStarted,   p.soilStarted, p.discarded,    bytes,         p.voiceCount,
            p.lastCanGain,    p.lastSoilGain, p.sowStarted,  p.seedsStarted, p.lastSowGain, p.lastSeedsGain};
}
