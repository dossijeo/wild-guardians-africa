#include "water-sound.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <condition_variable>
#include <map>
#include <mutex>
#include <thread>

namespace {
constexpr size_t maxClip = 4u * 1024 * 1024, maxWorkers = 32;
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
};
struct Voice {
    uint64_t gen = 0;
    SDL_AudioStream *can = nullptr, *soil = nullptr;
    float canAttenuation = 1, soilAttenuation = 1;
};
void destroy(Voice &v) {
    if (v.can)
        SDL_DestroyAudioStream(v.can);
    if (v.soil)
        SDL_DestroyAudioStream(v.soil);
    v.can = v.soil = nullptr;
}
} // namespace
struct WaterSound::Impl {
    Loader loader;
    std::filesystem::path base;
    mutable std::mutex mu;
    std::condition_variable cv;
    std::map<std::string, Entry> desired;
    std::array<std::shared_ptr<Clip>, 2> clips{};
    std::array<bool, 2> wanted{}, loading{}, failed{};
    std::thread reader, audio;
    bool active = false, paused = false, stop = false;
    float gain = 1;
    uint64_t generation = 0, epoch = 0, revision = 0;
    size_t canStarted = 0, soilStarted = 0, discarded = 0, voiceCount = 0;
    float lastCanGain = -1, lastSoilGain = -1;
    explicit Impl(Loader l) : loader(l ? std::move(l) : loadWav) {}
    void readLoop() {
        for (;;) {
            int which = -1;
            uint64_t token = 0;
            std::filesystem::path folder;
            {
                std::unique_lock<std::mutex> l(mu);
                cv.wait(l, [&] {
                    return stop || (wanted[0] && !loading[0] && !clips[0] && !failed[0]) ||
                           (wanted[1] && !loading[1] && !clips[1] && !failed[1]);
                });
                if (stop)
                    return;
                for (int i = 0; i < 2; i++)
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
                ok = loader(folder / "defense" /
                                (which == 0 ? "farm_watering_can.wav" : "farm_water_soil.wav"),
                            clip->spec, clip->data) &&
                     !clip->data.empty() && clip->data.size() <= maxClip;
            } catch (...) {
                ok = false;
            }
            {
                std::lock_guard<std::mutex> l(mu);
                loading[which] = false;
                if (!stop && token == epoch) {
                    if (ok)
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
                        if (!e.canRequested && clips[0]) {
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
                const float voiceGain = nextGain * (job.kind == 0 ? .35f : .16f) * job.attenuation;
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
                auto *&slot = job.kind == 0 ? v.can : v.soil;
                if (slot)
                    SDL_DestroyAudioStream(slot);
                slot = stream;
                if (job.kind == 0)
                    v.canAttenuation = job.attenuation;
                else
                    v.soilAttenuation = job.attenuation;
                {
                    std::lock_guard<std::mutex> l(mu);
                    if (job.kind == 0) {
                        ++canStarted;
                        lastCanGain = SDL_GetAudioStreamGain(stream);
                    } else {
                        ++soilStarted;
                        lastSoilGain = SDL_GetAudioStreamGain(stream);
                    }
                }
            }
            {
                std::lock_guard<std::mutex> l(mu);
                voiceCount = 0;
                for (auto &p : voices)
                    voiceCount += (p.second.can ? 1 : 0) + (p.second.soil ? 1 : 0);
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
    auto it = p.desired.find(worker);
    if (kind == "can-stop") {
        if (it == p.desired.end() || it->second.task != task || it->second.target != target)
            return false;
        p.desired.erase(it);
        ++p.revision;
        p.cv.notify_all();
        return true;
    }
    if (kind == "can-start") {
        if (it != p.desired.end() && it->second.task == task && it->second.target == target)
            return false;
        if (it == p.desired.end() && p.desired.size() >= maxWorkers)
            return false;
        p.desired[worker] = Entry{task, target, ++p.generation};
        p.desired[worker].canAttenuation = attenuation;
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
        }
    } else
        p.wanted[0] = !p.desired.empty();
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
    return {p.desired.size(), p.canStarted,  p.soilStarted, p.discarded, bytes,
            p.voiceCount,     p.lastCanGain, p.lastSoilGain};
}
