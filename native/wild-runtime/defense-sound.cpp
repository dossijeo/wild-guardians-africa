#include "defense-sound.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <filesystem>
#include <string>
#include <unordered_map>
#include <vector>

namespace {
constexpr std::array<const char *, 20> names = {
    {"game_attack_alert", "game_attack_over", "spirit_power_activate", "beast_take_damage", "build_place",
     "build_wood", "build_stone", "build_adobe", "build_repair", "wall_hit_thorns", "wall_hit_wood",
     "wall_hit_stone", "wall_hit_adobe", "wall_hit_reinforced_adobe", "wall_collapse_full",
     "ui_buy", "farm_crop_to_crate", "eco_crop_sold", "farm_crate_move", "ui_click"}};
struct Clip {
    SDL_AudioSpec spec{};
    std::vector<Uint8> data;
    bool attempted = false;
};
} // namespace
struct DefenseSound::Impl {
    std::unordered_map<std::string, Clip> clips;
    std::unordered_map<std::string, Uint64> last;
    std::array<SDL_AudioStream *, 4> streams{};
    bool active = false, paused = false, deviceFailed = false;
    float gain = 1.f;
    Clip *get(const std::string &id) {
        if (std::none_of(names.begin(), names.end(), [&](const char *n) { return id == n; }))
            return nullptr;
        auto &clip = clips[id];
        if (clip.attempted)
            return clip.data.empty() ? nullptr : &clip;
        clip.attempted = true;
        const char *base = SDL_GetBasePath();
        if (!base)
            return nullptr;
        const auto file = id == "ui_click" ? std::filesystem::u8path(base) / "media" / "click.wav"
                                         : std::filesystem::u8path(base) / "defense" / (id + ".wav");
        Uint8 *bytes = nullptr;
        Uint32 size = 0;
        if (!SDL_LoadWAV(file.u8string().c_str(), &clip.spec, &bytes, &size)) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Defense sound %s unavailable: %s", id.c_str(),
                        SDL_GetError());
            return nullptr;
        }
        if (size)
            clip.data.assign(bytes, bytes + size);
        SDL_free(bytes);
        return clip.data.empty() ? nullptr : &clip;
    }
    void clear() {
        for (auto &s : streams) {
            if (s)
                SDL_DestroyAudioStream(s);
            s = nullptr;
        }
        clips.clear();
        last.clear();
    }
};
DefenseSound::DefenseSound() : impl(std::make_unique<Impl>()) {}
DefenseSound::~DefenseSound() { close(); }
void DefenseSound::open(float gain) {
    auto &p = *impl;
    if (!p.active)
        p.deviceFailed = false;
    p.active = true;
    p.gain = std::isfinite(gain) ? std::clamp(gain, 0.f, 1.f) : 0.f;
    for (auto *s : p.streams)
        if (s)
            SDL_SetAudioStreamGain(s, p.gain);
}
bool DefenseSound::play(const std::string &cue) {
    auto &p = *impl;
    if (!p.active || p.paused || p.deviceFailed || p.gain <= 0)
        return false;
    const Uint64 now = SDL_GetTicks();
    auto it = p.last.find(cue);
    if (it != p.last.end() && now - it->second < 180)
        return false;
    Clip *clip = p.get(cue);
    if (!clip)
        return false;
    for (auto &stream : p.streams) {
        if (stream && SDL_GetAudioStreamQueued(stream) > 0)
            continue;
        // Streams belong to a clip's source format; recreate before reuse.
        if (stream) {
            SDL_DestroyAudioStream(stream);
            stream = nullptr;
        }
        stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &clip->spec, nullptr, nullptr);
        if (!stream) {
            p.deviceFailed = true;
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Defense audio unavailable: %s", SDL_GetError());
            return false;
        }
        SDL_SetAudioStreamGain(stream, p.gain);
        if (!SDL_PutAudioStreamData(stream, clip->data.data(), int(clip->data.size())) ||
            !SDL_ResumeAudioStreamDevice(stream)) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Defense audio playback failed: %s", SDL_GetError());
            SDL_DestroyAudioStream(stream);
            stream = nullptr;
            return false;
        }
        p.last[cue] = SDL_GetTicks();
        return true;
    }
    // Four active voices: drop excess instead of accumulating an unbounded queue.
    return false;
}
void DefenseSound::suspend(bool paused) {
    auto &p = *impl;
    if (p.paused == paused)
        return;
    p.paused = paused;
    for (auto *s : p.streams)
        if (s) {
            if (paused)
                SDL_PauseAudioStreamDevice(s);
            else
                SDL_ResumeAudioStreamDevice(s);
        }
}
void DefenseSound::close() {
    if (!impl)
        return;
    impl->active = false;
    impl->paused = false;
    impl->deviceFailed = false;
    impl->clear();
}
