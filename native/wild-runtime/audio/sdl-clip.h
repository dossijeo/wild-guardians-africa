#pragma once
#include "clip.h"
#include <SDL3/SDL.h>
#include <exception>
#include <utility>

namespace wild::audio {
inline bool load(const std::filesystem::path &asset, SDL_AudioSpec &spec, std::vector<Uint8> &data,
                 unsigned seconds, size_t maxBytes) {
    try {
        auto clip = decode(asset, seconds);
        if (clip.data.size() > maxBytes) return SDL_SetError("Decoded audio exceeds size limit");
        spec = {SDL_AUDIO_S16, clip.channels, rate};
        data = std::move(clip.data);
        return true;
    } catch (const std::exception &e) {
        return SDL_SetError("%s", e.what());
    }
}
} // namespace wild::audio
