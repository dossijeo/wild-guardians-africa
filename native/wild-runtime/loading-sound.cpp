#include "audio/sdl-clip.h"
#include "loading-sound.h"
#include "resources/sdl-root.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <array>
#include <future>
#include <chrono>
#include <cmath>
#include <filesystem>
#include <string>
#include <vector>

namespace {
struct Clip {
    SDL_AudioSpec spec{};
    std::vector<Uint8> data;
};
bool loadClip(const char *name, Clip &clip) {
    const char *base = wild::resource::basePath();
    if (!base)
        return false;
    const auto file = std::filesystem::u8path(base) / "loading" / name;
    return wild::audio::load(file, clip.spec, clip.data, 60, 12u << 20);
}
void warning(const char *cue) {
    SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Loading sound %s unavailable: %s", cue, SDL_GetError());
}
} // namespace
struct LoadingSound::Impl {
    using Bank = std::array<Clip, 3>;
    std::future<Bank> pending;
    Bank bank;
    bool loaded = false;
    const Clip *loopClip = nullptr;
    SDL_AudioStream *loop = nullptr;
    std::array<SDL_AudioStream *, 2> plants{};
    size_t cursor = 0;
    bool active = false, night = false, paused = false;
    float gain = 1.f;
    static void SDLCALL feed(void *userdata, SDL_AudioStream *stream, int requested, int) {
        auto *self = static_cast<Impl *>(userdata);
        if (!self || !self->loopClip || self->loopClip->data.empty() || requested <= 0)
            return;
        while (requested > 0) {
            size_t count = std::min<size_t>(size_t(requested), self->loopClip->data.size() - self->cursor);
            if (!SDL_PutAudioStreamData(stream, self->loopClip->data.data() + self->cursor, int(count)))
                return;
            self->cursor = (self->cursor + count) % self->loopClip->data.size();
            requested -= int(count);
        }
    }
    void closeLoop() {
        if (loop)
            SDL_DestroyAudioStream(loop); // joins SDL callback before clip storage changes
        loop = nullptr;
        cursor = 0;
        loopClip = nullptr;
    }
    void closePlants() {
        for (auto *&s : plants) {
            if (s)
                SDL_DestroyAudioStream(s);
            s = nullptr;
        }
    }
};
LoadingSound::LoadingSound() : impl(std::make_unique<Impl>()) {
}
LoadingSound::~LoadingSound() {
    stop();
}
void LoadingSound::warm() {
    if (!impl || impl->pending.valid() || impl->loaded) return;
    try {
        impl->pending = std::async(std::launch::async, [] {
            Impl::Bank bank;
            const char *names[] = {"amb_birds.opus", "amb_night.opus", "farm_crop_interact.opus"};
            for (size_t i = 0; i < bank.size(); ++i)
                if (!loadClip(names[i], bank[i])) warning(names[i]);
            return bank;
        });
    } catch (const std::system_error &e) {
        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Garden audio unavailable: %s", e.what());
    }
}
void LoadingSound::poll() {
    if (!impl || !impl->pending.valid() ||
        impl->pending.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return;
    try {
        impl->bank = impl->pending.get();
        impl->loaded = true;
        if (impl->active) start(impl->night, impl->gain);
    } catch (const std::exception &e) {
        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Garden audio unavailable: %s", e.what());
    }
}
void LoadingSound::start(bool night, float gain) {
    if (!impl)
        return;
    auto &p = *impl;
    p.gain = std::isfinite(gain) ? std::clamp(gain, 0.f, 1.f) : 0.f;
    for (auto *stream : p.plants)
        if (stream)
            SDL_SetAudioStreamGain(stream, p.gain);
    if (p.active && p.loop && p.night == night) {
        SDL_SetAudioStreamGain(p.loop, p.gain);
        return;
    }
    p.closeLoop();
    p.active = true;
    p.night = night;
    const char *name = night ? "amb_night.opus" : "amb_birds.opus";
    if (!p.loaded) { warm(); return; }
    p.loopClip = &p.bank[night ? 1 : 0];
    if (p.loopClip->data.empty()) return;
    p.loop = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &p.loopClip->spec, Impl::feed, &p);
    if (!p.loop) {
        warning(name);
        p.loopClip = nullptr;
        return;
    }
    SDL_SetAudioStreamGain(p.loop, p.gain);
    if (!p.paused && !SDL_ResumeAudioStreamDevice(p.loop))
        warning(name);
}
void LoadingSound::plant() {
    if (!impl || !impl->active || impl->paused)
        return;
    auto &p = *impl;
    auto &plantClip = p.bank[2];
    if (plantClip.data.empty()) return;
    for (auto *&stream : p.plants) {
        if (stream && SDL_GetAudioStreamQueued(stream) > 0)
            continue;
        if (!stream)
            stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &plantClip.spec, nullptr,
                                               nullptr);
        if (!stream) {
            warning("farm_crop_interact.opus");
            return;
        }
        SDL_SetAudioStreamGain(stream, p.gain);
        if (!SDL_ClearAudioStream(stream) ||
            !SDL_PutAudioStreamData(stream, plantClip.data.data(), int(plantClip.data.size())) ||
            !SDL_ResumeAudioStreamDevice(stream))
            warning("farm_crop_interact.opus");
        return;
    }
}
void LoadingSound::suspend(bool paused) {
    if (!impl || impl->paused == paused)
        return;
    auto &p = *impl;
    p.paused = paused;
    const auto set = [paused](SDL_AudioStream *s) {
        if (s) {
            if (paused)
                SDL_PauseAudioStreamDevice(s);
            else
                SDL_ResumeAudioStreamDevice(s);
        }
    };
    set(p.loop);
    for (auto *s : p.plants)
        set(s);
}
void LoadingSound::stop() {
    if (!impl)
        return;
    impl->active = false;
    impl->closeLoop();
    impl->closePlants();
}
