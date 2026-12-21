#include "world-ambient.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <atomic>
#include <cmath>

namespace {
enum Cue { Wind, Birds, Insects, Night, River, Coast };
struct Layer {
    std::unique_ptr<Uint8, decltype(&SDL_free)> bytes{nullptr, SDL_free};
    size_t frames = 0, cursor = 0;
    std::atomic<float> gain{0};
};
constexpr const char *clips[] = {"ambient/amb_wind_soft.wav", "loading/amb_birds.wav",
                                 "ambient/amb_insects.wav",   "loading/amb_night.wav",
                                 "ambient/amb_river.wav",     "ambient/amb_coast_mangrove.wav"};
} // namespace
struct WorldAmbient::Impl {
    std::array<Layer, 6> layers;
    SDL_AudioStream *stream = nullptr;
    std::atomic<bool> signal{false};
    bool suspended = true;
    // Only this callback advances the cursors. The owning thread changes gains
    // and destroys the stream before retiring any PCM memory.
    static void SDLCALL feed(void *user, SDL_AudioStream *stream, int requested, int) {
        auto &p = *static_cast<Impl *>(user);
        while (requested > 0) {
            float out[512 * 2]{};
            const size_t frames = std::min<size_t>(512, (size_t(requested) + 7) / 8);
            for (auto &l : p.layers) {
                if (!l.frames)
                    continue;
                const float level = l.gain.load(std::memory_order_relaxed) / 32768.f;
                if (level > 0) {
                    const auto *pcm = reinterpret_cast<const Sint16 *>(l.bytes.get());
                    for (size_t i = 0; i < frames; ++i) {
                        out[2 * i] += pcm[2 * l.cursor] * level;
                        out[2 * i + 1] += pcm[2 * l.cursor + 1] * level;
                        if (++l.cursor == l.frames)
                            l.cursor = 0;
                    }
                } else
                    l.cursor = (l.cursor + frames) % l.frames;
            }
            const int size = int(frames * 8);
            if (!SDL_PutAudioStreamData(stream, out, size))
                return;
            if (!p.signal.load(std::memory_order_relaxed) &&
                std::any_of(out, out + 2 * frames, [](float v) { return std::abs(v) > .00001f; }))
                p.signal.store(true, std::memory_order_relaxed);
            requested -= size;
        }
    }
    ~Impl() {
        if (stream)
            SDL_DestroyAudioStream(stream);
    }
};

WorldAmbient::WorldAmbient() = default;
WorldAmbient::~WorldAmbient() = default;
void WorldAmbient::open(int biome, const std::filesystem::path &root) {
    close();
    auto p = std::make_unique<Impl>();
    for (size_t i = 0; i < p->layers.size(); ++i) {
        if ((i == River && biome != 1 && biome != 4) || (i == Coast && biome != 2))
            continue;
        auto &l = p->layers[i];
        SDL_AudioSpec spec{};
        Uint8 *bytes = nullptr;
        Uint32 size = 0;
        auto path = (root / clips[i]).u8string();
        if (!SDL_LoadWAV(path.c_str(), &spec, &bytes, &size)) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Ambient unavailable %s: %s", clips[i], SDL_GetError());
            continue;
        }
        l.bytes.reset(bytes);
        if (!bytes || !size || size % 4 || spec.channels != 2 || spec.freq != 44100 ||
            spec.format != SDL_AUDIO_S16LE) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Invalid ambient PCM: %s", clips[i]);
            l.bytes.reset();
            continue;
        }
        l.frames = size / 4;
    }
    if (std::none_of(p->layers.begin(), p->layers.end(), [](auto &l) { return l.frames != 0; }))
        return;
    SDL_AudioSpec spec{SDL_AUDIO_F32, 2, 44100};
    p->stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, Impl::feed, p.get());
    if (!p->stream) {
        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Ambient device unavailable: %s", SDL_GetError());
        return;
    }
    impl = std::move(p);
}
void WorldAmbient::update(const WorldAmbientState &s, float dt, float gain) {
    if (!impl)
        return;
    std::array<float, 6> target{};
    if (!s.finished) {
        float pause = s.paused ? .25f : 1.f;
        const bool night = s.time >= 300;
        target[Wind] = .35f * pause;
        target[night ? Insects : Birds] = .22f * pause;
        if (night)
            target[Night] = .20f * pause;
        if (std::isfinite(s.shore) && s.shore >= 0) {
            const float d = s.shore / 12.f;
            const float water = .30f / (1 + d * d) * pause;
            if (water > .008f)
                target[River] = target[Coast] = water;
        }
    }
    gain = std::isfinite(gain) ? std::clamp(gain, 0.f, 1.f) : 0.f;
    const float alpha = std::isfinite(dt) && dt > 0 ? -std::expm1(-std::min(dt, 2.f) / .08f) : 0;
    for (size_t i = 0; i < target.size(); ++i) {
        auto &l = impl->layers[i];
        if (!l.frames)
            continue;
        float current = l.gain.load(std::memory_order_relaxed);
        const float desired = target[i] * gain;
        if (gain == 0 || std::abs(current - desired) < .00001f)
            current = desired;
        else
            current += (desired - current) * alpha;
        l.gain.store(current, std::memory_order_relaxed);
    }
}
void WorldAmbient::suspend(bool paused) {
    if (!impl || impl->suspended == paused)
        return;
    if (paused ? SDL_PauseAudioStreamDevice(impl->stream) : SDL_ResumeAudioStreamDevice(impl->stream))
        impl->suspended = paused;
    else
        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Ambient device state: %s", SDL_GetError());
}
void WorldAmbient::close() { impl.reset(); }
std::array<float, 6> WorldAmbient::levels() const {
    std::array<float, 6> a{};
    if (impl)
        for (size_t i = 0; i < a.size(); ++i)
            a[i] = impl->layers[i].gain.load();
    return a;
}
unsigned WorldAmbient::activeLayers() const {
    unsigned n = 0;
    if (impl)
        for (auto &l : impl->layers)
            if (l.frames)
                ++n;
    return n;
}
bool WorldAmbient::suppliedSignal() const { return impl && impl->signal.load(); }
