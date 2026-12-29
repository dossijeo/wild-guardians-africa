#include "tutorial-voice.h"
#include "resources/layout.h"
#include "audio/clip.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <cmath>
#include <condition_variable>
#include <fstream>
#include <json.hpp>
#include <mutex>
#include <optional>
#include <thread>
#include <utility>
#include <vector>

namespace {
struct Job {
    std::string id, variant, language;
    std::uint64_t generation = 0, serial = 0;
};
struct Result {
    Job job;
    SDL_AudioSpec spec{};
    std::vector<Uint8> data;
    std::string error, voiceId;
};
bool safeName(const std::string &s) {
    return !s.empty() && s.size() < 180 && s.find("..") == std::string::npos &&
           s.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-") ==
               std::string::npos;
}
Result load(const std::filesystem::path &dir, Job job) {
    Result result;
    result.job = std::move(job);
    try {
        const auto file = dir / "index.json";
        auto in = wild::resource::locate(file).stream(true);
        if (in && in.tellg() > 1024 * 1024)
            throw std::runtime_error("Tutorial index too large");
        in.seekg(0);
        if (!in)
            throw std::runtime_error("Tutorial index unavailable");
        const auto index = nlohmann::json::parse(in);
        if (index.at("version") != 1 || index.at("complete") != true || !index.at("records").is_array())
            throw std::runtime_error("Invalid tutorial index");
        std::string name;
        int matches = 0;
        for (const auto &item : index.at("records"))
            if (item.at("id") == result.job.id && item.at("variant") == result.job.variant &&
                item.at("language") == result.job.language) {
                name = item.at("path").get<std::string>();
                // Older indexes may lack gesture metadata. Their audio remains playable.
                result.voiceId = item.value("voiceId", std::string{});
                ++matches;
            }
        if (matches != 1 || !safeName(name) || (std::filesystem::path(name).extension() != ".opus" &&
            std::filesystem::path(name).extension() != ".wav"))
            throw std::runtime_error("Tutorial clip unavailable or ambiguous");
        const auto audio = dir / name;
        if (audio.extension() == ".opus") {
            auto clip = wild::audio::decode(audio, 60, true);
            result.spec = {SDL_AUDIO_S16, clip.channels, wild::audio::rate};
            result.data = std::move(clip.data);
            return result;
        }
        const auto size = std::filesystem::file_size(audio);
        if (size < 44 || size > 8 * 1024 * 1024)
            throw std::runtime_error("Tutorial clip outside size limit");
        Uint8 *bytes = nullptr;
        Uint32 length = 0;
        if (!SDL_LoadWAV(audio.u8string().c_str(), &result.spec, &bytes, &length))
            throw std::runtime_error(std::string("Tutorial WAV: ") + SDL_GetError());
        if (length > 8 * 1024 * 1024 || !length) {
            SDL_free(bytes);
            throw std::runtime_error("Tutorial decoded audio outside size limit");
        }
        std::unique_ptr<Uint8, decltype(&SDL_free)> owner(bytes, SDL_free);
        result.data.assign(bytes, bytes + length);
    } catch (const std::exception &e) {
        result.error = e.what();
    }
    return result;
}
} // namespace
struct TutorialVoice::Impl {
    std::filesystem::path dir;
    std::mutex mutex;
    std::condition_variable cv;
    bool stop = false;
    std::optional<Job> job;
    std::optional<Result> ready;
    std::uint64_t serial = 0, generation = 0;
    bool hasGeneration = false, paused = false;
    float gain = 1;
    Status status = Status::idle;
    std::string error, voiceId, language;
    double elapsed = 0, duration = 0;
    Uint64 clockAt = 0;
    bool clockRunning = false;
    SDL_AudioStream *stream = nullptr;
    Uint64 emptyAt = 0;
    // Last member: the reader can run immediately upon construction.
    std::thread thread;
    explicit Impl(std::filesystem::path p)
        : dir(std::move(p)), thread([this] {
              for (;;) {
                  Job next;
                  {
                      std::unique_lock<std::mutex> lock(mutex);
                      cv.wait(lock, [&] { return stop || job.has_value(); });
                      if (stop)
                          return;
                      next = std::move(*job);
                      job.reset();
                  }
                  auto r = load(dir, std::move(next));
                  {
                      std::lock_guard<std::mutex> lock(mutex);
                      if (stop)
                          return;
                      if (r.job.serial == serial)
                          ready = std::move(r);
                  }
              }
          }) {}
    ~Impl() {
        {
            std::lock_guard<std::mutex> lock(mutex);
            stop = true;
            job.reset();
        }
        cv.notify_one();
        thread.join();
        if (stream)
            SDL_DestroyAudioStream(stream);
    }
    void stopClock() {
        if (clockRunning) {
            const Uint64 now = SDL_GetTicksNS();
            if (now >= clockAt)
                elapsed = std::min(duration, elapsed + double(now - clockAt) / 1000000000.0);
            clockRunning = false;
        }
    }
    void startClock() {
        if (!clockRunning) {
            clockAt = SDL_GetTicksNS();
            clockRunning = true;
        }
    }
    double played() const {
        if (!clockRunning)
            return elapsed;
        const Uint64 now = SDL_GetTicksNS();
        return std::min(duration, elapsed + (now >= clockAt ? double(now - clockAt) / 1000000000.0 : 0.0));
    }
    void stopStream() {
        stopClock();
        if (stream)
            SDL_DestroyAudioStream(stream);
        stream = nullptr;
        emptyAt = 0;
    }
};
TutorialVoice::TutorialVoice(std::filesystem::path dir) : impl(std::make_unique<Impl>(std::move(dir))) {}
TutorialVoice::~TutorialVoice() = default;
void TutorialVoice::start(const std::string &id, const std::string &variant, const std::string &language,
                          std::uint64_t generation) {
    auto &p = *impl;
    if (p.hasGeneration && generation == p.generation)
        return;
    p.stopStream();
    p.hasGeneration = true;
    p.generation = generation;
    p.error.clear();
    p.voiceId.clear();
    p.language = language;
    p.elapsed = 0;
    p.duration = 0;
    p.status = Status::loading;
    {
        std::lock_guard<std::mutex> lock(p.mutex);
        ++p.serial;
        p.ready.reset();
        p.job = Job{id, variant.empty() ? "default" : variant, language, generation, p.serial};
    }
    p.cv.notify_one();
}
void TutorialVoice::interrupt() {
    auto &p = *impl;
    p.stopStream();
    p.status = Status::idle;
    p.error.clear();
    p.voiceId.clear();
    p.language.clear();
    p.elapsed = 0;
    p.duration = 0;
    {
        std::lock_guard<std::mutex> lock(p.mutex);
        ++p.serial;
        p.job.reset();
        p.ready.reset();
    }
}
void TutorialVoice::volume(float gain) {
    auto &p = *impl;
    p.gain = std::isfinite(gain) ? std::clamp(gain, 0.f, 1.f) : 0.f;
    if (p.stream)
        SDL_SetAudioStreamGain(p.stream, p.gain);
}
void TutorialVoice::suspend(bool paused) {
    auto &p = *impl;
    if (p.paused == paused)
        return;
    p.paused = paused;
    p.emptyAt = 0;
    if (p.stream) {
        if (paused) {
            p.stopClock();
            if (!SDL_PauseAudioStreamDevice(p.stream)) {
                p.error = SDL_GetError();
                p.stopStream();
                p.status = Status::unavailable;
            }
        } else if (!SDL_ResumeAudioStreamDevice(p.stream)) {
            p.error = SDL_GetError();
            p.stopStream();
            p.status = Status::unavailable;
        } else if (p.status == Status::playing)
            p.startClock();
    }
}
TutorialVoice::Observation TutorialVoice::poll() {
    auto &p = *impl;
    std::optional<Result> result;
    {
        std::lock_guard<std::mutex> lock(p.mutex);
        if (p.ready) {
            result = std::move(p.ready);
            p.ready.reset();
        }
    }
    if (result && p.status == Status::loading && result->job.generation == p.generation) {
        p.voiceId = result->voiceId;
        if (!result->error.empty()) {
            p.status = Status::unavailable;
            p.error = result->error;
        } else {
            const auto bytesPerFrame = SDL_AUDIO_FRAMESIZE(result->spec);
            if (!bytesPerFrame || result->spec.freq <= 0) {
                p.status = Status::unavailable;
                p.error = "Invalid tutorial audio format";
                return {p.status, p.generation, p.error, p.voiceId, p.language, 0};
            }
            p.duration = double(result->data.size()) / (double(bytesPerFrame) * result->spec.freq);
            p.stream =
                SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &result->spec, nullptr, nullptr);
            if (!p.stream) {
                p.status = Status::unavailable;
                p.error = SDL_GetError();
            } else if (!SDL_SetAudioStreamGain(p.stream, p.gain) ||
                       !SDL_PutAudioStreamData(p.stream, result->data.data(), int(result->data.size())) ||
                       !SDL_FlushAudioStream(p.stream) ||
                       (!p.paused && !SDL_ResumeAudioStreamDevice(p.stream))) {
                p.error = SDL_GetError();
                p.stopStream();
                p.status = Status::unavailable;
            } else {
                p.status = Status::playing;
                if (!p.paused)
                    p.startClock();
            }
        }
    }
    if (p.status == Status::playing && !p.paused && p.stream) {
        const int queued = SDL_GetAudioStreamQueued(p.stream),
                  available = SDL_GetAudioStreamAvailable(p.stream);
        if (queued < 0 || available < 0) {
            p.error = SDL_GetError();
            p.stopStream();
            p.status = Status::unavailable;
        } else if (queued > 0 || available > 0)
            p.emptyAt = 0;
        else if (!p.emptyAt)
            p.emptyAt = SDL_GetTicks();
        else {
            SDL_AudioSpec output{};
            int frames = 0;
            const SDL_AudioDeviceID device = SDL_GetAudioStreamDevice(p.stream);
            if (!device || !SDL_GetAudioDeviceFormat(device, &output, &frames) || output.freq <= 0) {
                p.error = SDL_GetError();
                p.stopStream();
                p.status = Status::unavailable;
            } else if (SDL_GetTicks() - p.emptyAt >= Uint64(std::ceil(2000.0 * frames / output.freq))) {
                p.stopStream();
                p.status = Status::ended;
            }
        }
    }
    return {p.status, p.generation, p.error, p.voiceId, p.language, p.played()};
}
