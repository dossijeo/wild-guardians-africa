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
struct Sound {
    const char *file, *event;
    char family;
    float gain;
};
constexpr std::array<Sound, 7> sounds = {{{"farm_watering_can.wav", "", 'w', .35f},
                                          {"farm_water_soil.wav", "soil", 'w', .16f},
                                          {"farm_sow.wav", "farm_sow", 'p', .35f},
                                          {"farm_seeds_drop.wav", "farm_seeds_drop", 'p', .12f},
                                          {"farm_harvest_pick.wav", "farm_harvest_pick", 'c', .35f},
                                          {"farm_plant_pull.wav", "farm_plant_pull", 'c', .35f},
                                          {"eco_item_pickup.wav", "eco_item_pickup", 'c', .25f}}};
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
struct Marker {
    bool pending = false, sent = false;
    Uint64 deadline = 0;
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
struct Voice {
    uint64_t gen = 0;
    std::array<SDL_AudioStream *, sounds.size()> streams{};
    std::array<float, sounds.size()> attenuation{};
};
void destroy(Voice &v) {
    for (auto *&s : v.streams) {
        if (s)
            SDL_DestroyAudioStream(s);
        s = nullptr;
    }
}
} // namespace
struct WaterSound::Impl {
    Loader loader;
    std::filesystem::path base;
    mutable std::mutex mu;
    std::condition_variable cv;
    std::map<std::string, Entry> desired;
    std::array<std::shared_ptr<Clip>, sounds.size()> clips{};
    std::array<bool, sounds.size()> wanted{}, loading{}, failed{};
    std::thread reader, audio;
    bool active = false, paused = false, stop = false;
    float gain = 1;
    uint64_t generation = 0, epoch = 0, revision = 0;
    size_t discarded = 0, voiceCount = 0;
    std::array<size_t, sounds.size()> started{};
    std::array<float, sounds.size()> lastGain{{-1, -1, -1, -1, -1, -1, -1}};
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
                for (int i = 0; i < int(sounds.size()); i++)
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
                ok = loader(folder / "defense" / sounds[which].file, clip->spec, clip->data) &&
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
                        if (e.family == 'w' && !e.canRequested && clips[0]) {
                            e.canRequested = true;
                            jobs.push_back({p.first, e.gen, 0, clips[0], e.canAttenuation});
                        }
                        for (size_t i = 1; i < sounds.size(); ++i) {
                            auto &m = e.markers[i];
                            if (m.pending && SDL_GetTicks() >= m.deadline) {
                                m.pending = false;
                                ++discarded;
                            }
                            if (m.pending && clips[i]) {
                                m.pending = false;
                                jobs.push_back({p.first, e.gen, int(i), clips[i], m.attenuation});
                            }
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
                    for (size_t i = 0; i < sounds.size(); ++i)
                        if (p.second.streams[i])
                            SDL_SetAudioStreamGain(p.second.streams[i],
                                                   nextGain * sounds[i].gain * p.second.attenuation[i]);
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
                const float voiceGain = nextGain * sounds[job.kind].gain * job.attenuation;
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
                auto *&slot = v.streams[job.kind];
                if (slot)
                    SDL_DestroyAudioStream(slot);
                slot = stream;
                v.attenuation[job.kind] = job.attenuation;
                {
                    std::lock_guard<std::mutex> l(mu);
                    ++started[job.kind];
                    lastGain[job.kind] = SDL_GetAudioStreamGain(stream);
                }
            }
            {
                std::lock_guard<std::mutex> l(mu);
                voiceCount = 0;
                for (auto &p : voices)
                    for (auto *stream : p.second.streams)
                        if (stream)
                            ++voiceCount;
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
    char family = 0;
    bool start = false, finish = false;
    int sound = -1;
    if (kind == "can-start") {
        family = 'w';
        start = true;
    } else if (kind == "can-stop") {
        family = 'w';
        finish = true;
    } else if (kind == "plant-start") {
        family = 'p';
        start = true;
    } else if (kind == "plant-stop") {
        family = 'p';
        finish = true;
    } else if (kind == "contact-start") {
        family = 'c';
        start = true;
    } else if (kind == "contact-stop") {
        family = 'c';
        finish = true;
    } else
        for (size_t i = 1; i < sounds.size(); ++i)
            if (kind == sounds[i].event) {
                family = sounds[i].family;
                sound = int(i);
                break;
            }
    if (!family)
        return false;
    const std::string key = std::string(1, family) + worker;
    auto it = p.desired.find(key);
    if (finish) {
        if (it == p.desired.end() || it->second.task != task || it->second.target != target)
            return false;
        p.desired.erase(it);
        ++p.revision;
        p.cv.notify_all();
        return true;
    }
    if (start) {
        if (it != p.desired.end() && it->second.task == task && it->second.target == target)
            return false;
        if (it == p.desired.end() && p.desired.size() >= maxWorkers)
            return false;
        p.desired[key] = Entry{task, target, ++p.generation};
        p.desired[key].family = family;
        p.desired[key].canAttenuation = attenuation;
        if (family == 'w')
            p.wanted[0] = !p.paused;
        ++p.revision;
        p.cv.notify_all();
        return true;
    }
    if (sound > 0 && !p.paused && it != p.desired.end() && it->second.task == task &&
        it->second.target == target) {
        auto &m = it->second.markers[sound];
        if (!m.sent) {
            m.sent = true;
            m.pending = true;
            m.deadline = SDL_GetTicks() + 250;
            m.attenuation = attenuation;
            p.wanted[sound] = true;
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
            for (auto &marker : e.markers)
                marker.pending = false;
            if (e.family == 'w')
                e.markers[1].sent = true;
        }
    } else {
        p.wanted[0] = false;
        for (const auto &item : p.desired)
            if (item.second.family == 'w') {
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
    return {p.desired.size(), p.started[0],  p.started[1], p.discarded,   bytes,         p.voiceCount,
            p.lastGain[0],    p.lastGain[1], p.started[2], p.started[3],  p.lastGain[2], p.lastGain[3],
            p.started[4],     p.started[5],  p.started[6], p.lastGain[4], p.lastGain[5], p.lastGain[6]};
}
