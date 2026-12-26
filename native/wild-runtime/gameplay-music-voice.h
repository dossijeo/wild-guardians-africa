#pragma once
#include "gameplay-music-library.h"
#include <atomic>

namespace gameplay_cues {
// On the *base* logical device only. Other SDL devices, especially speech,
// alerts and the independent cue stream, do not pass through this callback.
struct Ducker {
    std::atomic<float> target{1.f};
    float level = 1.f, goal = 1.f, step = 0.f;
    int left = 0;

    static void SDLCALL mix(void *opaque, const SDL_AudioSpec *spec, float *buffer, int bytes) {
        auto &d = *static_cast<Ducker *>(opaque);
        const float next = d.target.load(std::memory_order_relaxed);
        if (d.goal != next) {
            d.goal = next;
            const int ms = next == 0 ? 300 : next < d.level ? 35 : 350;
            d.left = std::max(1, spec->freq * ms / 1000);
            d.step = (d.goal - d.level) / d.left;
        }
        if (!d.left && d.level == 1) return;
        const int frames = bytes / int(sizeof(float)) / spec->channels;
        for (int i = 0; i < frames; ++i) {
            if (d.left) {
                d.level += d.step;
                if (!--d.left) d.level = d.goal;
            }
            for (int ch = 0; ch < spec->channels; ++ch) *buffer++ *= d.level;
        }
    }
    // Only with the previous base device closed.
    void reset() {
        goal = level = target.load(std::memory_order_relaxed);
        left = 0;
    }
};

// All input is already stereo PCM16 at 48 kHz. Only the presentation thread
// replaces the shared owners, under the stream lock. No I/O, allocation,
// reference-count release or selection logic runs in the render loop.
struct Mixer {
    static constexpr uint32_t fade = 3840; // 80 ms
    struct Part {
        Sound sound;
        size_t frame = 0;
        float level = 0;
        bool active() const { return sound && frame < sound->frames; }
        void add(float *stereo, float envelope) {
            if (!active()) return;
            const auto *s = sound->samples() + 2 * frame++;
            const float scale = level * envelope / 32768.f;
            stereo[0] += s[0] * scale;
            stereo[1] += s[1] * scale;
        }
    };
    Part now, tail;
    uint32_t delay = 0, left = 0;
    Cue cue = Cue::none;
    char bank = 0;
    void play(Cue c, char b, const Sound &sound, uint32_t wait) {
        if (now.active() && now.frame) {
            tail = std::move(now);
            left = fade;
        }
        now = {sound, 0, gain(c)};
        cue = c;
        bank = b;
        delay = wait;
    }
    void render(float *output, size_t frames) {
        for (size_t i = 0; i < frames; ++i, output += 2) {
            output[0] = output[1] = 0.f;
            if (left) {
                tail.add(output, float(left) / fade);
                --left;
            }
            if (delay) --delay;
            else now.add(output, 1.f);
        }
    }
};

class Voice {
    SDL_AudioStream *stream_ = nullptr;
    Mixer mixer_;
    bool running_ = false, fault_ = false;
    std::atomic<bool> writeError_{false};
    static void SDLCALL feed(void *opaque, SDL_AudioStream *stream, int additional, int) {
        auto &v = *static_cast<Voice *>(opaque);
        float block[512 * 2];
        constexpr int stride = int(sizeof(float) * 2);
        while (additional > 0) {
            const int frames = std::min(512, 1 + (additional - 1) / stride);
            v.mixer_.render(block, size_t(frames));
            if (!SDL_PutAudioStreamData(stream, block, frames * stride)) {
                v.writeError_.store(true, std::memory_order_relaxed);
                return;
            }
            additional -= frames * stride;
        }
    }
    bool fail() {
        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Gameplay cue stream: %s", SDL_GetError());
        close();
        fault_ = true;
        return false;
    }
  public:
    struct State {
        Cue cue = Cue::none;
        char bank = 0;
        size_t position = 0;
    };
    Voice() = default;
    Voice(const Voice &) = delete;
    Voice &operator=(const Voice &) = delete;
    ~Voice() { close(); }
    void close() {
        if (stream_) SDL_DestroyAudioStream(stream_);
        stream_ = nullptr;
        mixer_ = {};
        running_ = fault_ = false;
        writeError_.store(false, std::memory_order_relaxed);
    }
    bool update(bool paused, float volume) {
        if (fault_) return false;
        if (!stream_) {
            SDL_AudioSpec spec{SDL_AUDIO_F32, 2, 48000};
            stream_ = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, feed, this);
            if (!stream_) return fail();
        }
        if (writeError_.load(std::memory_order_relaxed) || !SDL_SetAudioStreamGain(stream_, volume))
            return fail();
        if (running_ == paused) {
            if (!(paused ? SDL_PauseAudioStreamDevice(stream_) : SDL_ResumeAudioStreamDevice(stream_)))
                return fail();
            running_ = !paused;
        }
        return true;
    }
    bool play(Cue cue, char bank, const Sound &clip, uint32_t wait) {
        if (!stream_) return false;
        if (!SDL_LockAudioStream(stream_)) return fail();
        mixer_.play(cue, bank, clip, wait);
        return SDL_UnlockAudioStream(stream_) || fail();
    }
    State state() {
        State out;
        if (!stream_) return out;
        if (!SDL_LockAudioStream(stream_)) {
            fail();
            return out;
        }
        if (mixer_.now.active())
            out = {mixer_.cue, mixer_.bank, mixer_.now.frame};
        else {
            mixer_.now = {};
            if (!mixer_.left) mixer_.tail = {};
        }
        if (!SDL_UnlockAudioStream(stream_)) fail();
        return out;
    }
};
} // namespace gameplay_cues
