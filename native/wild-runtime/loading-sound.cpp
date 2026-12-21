#include "loading-sound.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <array>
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
    const char *base = SDL_GetBasePath();
    if (!base)
        return false;
    const auto file = std::filesystem::u8path(base) / "loading" / name;
    Uint8 *bytes = nullptr;
    Uint32 length = 0;
    if (!SDL_LoadWAV(file.u8string().c_str(), &clip.spec, &bytes, &length))
        return false;
    if (length)
        clip.data.assign(bytes, bytes + length);
    SDL_free(bytes);
    return !clip.data.empty();
}
void warning(const char *cue) {
    SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Loading sound %s unavailable: %s", cue, SDL_GetError());
}
} // namespace
struct LoadingSound::Impl {
    Clip loopClip, plantClip;
    SDL_AudioStream *loop = nullptr;
    std::array<SDL_AudioStream *, 2> plants{};
    size_t cursor = 0;
    bool active = false, night = false, paused = false;
    float gain = 1.f;
    static void SDLCALL feed(void *userdata, SDL_AudioStream *stream, int requested, int) {
        auto *self = static_cast<Impl *>(userdata);
        if (!self || self->loopClip.data.empty() || requested <= 0)
            return;
        while (requested > 0) {
            size_t count = std::min<size_t>(size_t(requested), self->loopClip.data.size() - self->cursor);
            if (!SDL_PutAudioStreamData(stream, self->loopClip.data.data() + self->cursor, int(count)))
                return;
            self->cursor = (self->cursor + count) % self->loopClip.data.size();
            requested -= int(count);
        }
    }
    void closeLoop() {
        if (loop)
            SDL_DestroyAudioStream(loop); // joins SDL callback before clip storage changes
        loop = nullptr;
        cursor = 0;
        loopClip = Clip{};
    }
    void closePlants() {
        for (auto *&s : plants) {
            if (s)
                SDL_DestroyAudioStream(s);
            s = nullptr;
        }
        plantClip = Clip{};
    }
};
LoadingSound::LoadingSound() : impl(std::make_unique<Impl>()) {
}
LoadingSound::~LoadingSound() {
    stop();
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
    const char *name = night ? "amb_night.wav" : "amb_birds.wav";
    if (!loadClip(name, p.loopClip)) {
        warning(name);
        return;
    }
    p.loop = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &p.loopClip.spec, Impl::feed, &p);
    if (!p.loop) {
        warning(name);
        p.loopClip = Clip{};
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
    if (p.plantClip.data.empty() && !loadClip("farm_crop_interact.wav", p.plantClip)) {
        warning("farm_crop_interact.wav");
        return;
    }
    for (auto *&stream : p.plants) {
        if (stream && SDL_GetAudioStreamQueued(stream) > 0)
            continue;
        if (!stream)
            stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &p.plantClip.spec, nullptr,
                                               nullptr);
        if (!stream) {
            warning("farm_crop_interact.wav");
            return;
        }
        SDL_SetAudioStreamGain(stream, p.gain);
        if (!SDL_ClearAudioStream(stream) ||
            !SDL_PutAudioStreamData(stream, p.plantClip.data.data(), int(p.plantClip.data.size())) ||
            !SDL_ResumeAudioStreamDevice(stream))
            warning("farm_crop_interact.wav");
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
