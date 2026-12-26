#pragma once
#include "profile.h"
#include "opening-stream.h"
#include "wild-ui.h"
#include <algorithm>
#include <chrono>
#include <future>
#include <memory>
#include <vector>

// The media clock starts at the first drawable video frame. Campaign preparation
// has its own lifecycle. Neither rendering nor decoding advances the game clock.
class OpeningPlayer {
    struct Audio {
        SDL_AudioStream *stream = nullptr;
        Uint8 *samples = nullptr;
        ~Audio() {
            if (stream)
                SDL_DestroyAudioStream(stream);
            SDL_free(samples);
        }
        bool open(const std::filesystem::path &path, float gain) {
            SDL_AudioSpec format{};
            Uint32 bytes = 0;
            if (!SDL_LoadWAV(path.u8string().c_str(), &format, &samples, &bytes) || format.channels != 2 ||
                format.freq != 48000 || format.format != SDL_AUDIO_S16LE || !bytes ||
                bytes > 16u * 1024u * 1024u)
                return false;
            stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &format, nullptr, nullptr);
            return stream && SDL_SetAudioStreamGain(stream, std::clamp(gain, 0.f, 1.f)) &&
                   SDL_PutAudioStreamDataNoCopy(stream, samples, int(bytes), nullptr, nullptr) &&
                   SDL_FlushAudioStream(stream);
        }
    };
    using Sound = std::unique_ptr<Audio>;
    std::future<Sound> pending;
    Sound audio;
    OpeningStream stream;
    UiRenderer video;
    std::vector<UiVertex> vertices;
    Uint64 last = 0;
    double age = 0, waiting = 0;
    bool started = false, skipping = false, english = false, frozen = false;
    int width = 0, height = 0;
    bool pressed = false;
    SDL_FingerID finger{};
    bool touch = false;
    Uint64 hintUntil = 0;
    static float inset(int w, int h) { return std::max(12.f, .025f * std::min(w, h)); }
    static bool hit(float x, float y, int w, int h) {
        const float gap = inset(w, h);
        return x >= w - gap - 116 && x <= w - gap && y >= h - gap - 46 && y <= h - gap;
    }
    void quad(float x, float y, float w, float h, bool black) {
        const auto corner = [&](float u, float v) {
            const float c = black ? 0.f : 1.f;
            vertices.push_back({x + u * w, y + v * h, black ? -1.f : u, v, c, c, c, 1, 0, 0, 1, 1});
        };
        corner(0, 0);
        corner(1, 0);
        corner(1, 1);
        corner(0, 0);
        corner(1, 1);
        corner(0, 1);
    }
    void changeTime(Uint64 now) {
        if (last && !frozen) {
            const double elapsed = double(now - last) * 1e-9;
            if (started)
                age += elapsed;
            else
                waiting += elapsed;
        }
        last = now;
    }

  public:
    enum class Result { playing, finished, failed };
    ~OpeningPlayer() {
        stop();
        video.release();
    }
    void stop() {
        stream.stop();
        audio.reset();
        if (pending.valid()) {
            pending.wait();
            pending = {};
        }
    }
    bool open(SDL_GPUDevice *device, SDL_GPUTextureFormat format, const Preferences &p) {
        const auto *base = SDL_GetBasePath();
        if (!base)
            return false;
        const auto dir = std::filesystem::u8path(base) / "opening";
        english = p.english;
        vertices.reserve(12);
        if (!video.init(device, format, nullptr, 1280, 720, false, true) || !stream.start(dir / "intro.mp4"))
            return false;
        if (p.sfx > 0 && SDL_WasInit(SDL_INIT_AUDIO)) {
            pending = std::async(std::launch::async, [path = dir / "intro.wav", volume = p.sfx]() -> Sound {
                auto loaded = std::make_unique<Audio>();
                if (loaded->open(path, volume))
                    return loaded;
                SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Opening audio unavailable: %s", SDL_GetError());
                return {};
            });
        }
        last = SDL_GetTicksNS();
        return true;
    }
    bool playing() const { return started; }
    bool withAudio() const { return audio != nullptr; }
    double time() const { return age; }
    void suspend(bool pause) {
        if (frozen == pause)
            return;
        changeTime(SDL_GetTicksNS());
        frozen = pause;
        if (started && audio) {
            if (pause)
                SDL_PauseAudioStreamDevice(audio->stream);
            else
                SDL_ResumeAudioStreamDevice(audio->stream);
        }
    }
    void event(const SDL_Event &ev, int w, int h) {
        if (ev.type == SDL_EVENT_KEY_DOWN && !ev.key.repeat &&
            (ev.key.key == SDLK_SPACE || ev.key.key == SDLK_RETURN || ev.key.key == SDLK_ESCAPE))
            skipping = true;
        if (ev.type == SDL_EVENT_WINDOW_FOCUS_LOST || ev.type == SDL_EVENT_FINGER_CANCELED)
            pressed = false;
        if (ev.type == SDL_EVENT_MOUSE_MOTION)
            hintUntil = SDL_GetTicks() + 2400;
        const bool down = ev.type == SDL_EVENT_FINGER_DOWN || ev.type == SDL_EVENT_MOUSE_BUTTON_DOWN;
        if (!down && ev.type != SDL_EVENT_FINGER_UP && ev.type != SDL_EVENT_MOUSE_BUTTON_UP)
            return;
        const bool isTouch = ev.type == SDL_EVENT_FINGER_DOWN || ev.type == SDL_EVENT_FINGER_UP;
        if (!isTouch && ev.button.button != SDL_BUTTON_LEFT)
            return;
        const bool inside =
            hit(isTouch ? ev.tfinger.x * w : ev.button.x, isTouch ? ev.tfinger.y * h : ev.button.y, w, h);
        if (down) {
            if (pressed)
                return;
            pressed = inside && SDL_GetTicks() < hintUntil;
            touch = isTouch;
            if (touch)
                finger = ev.tfinger.fingerID;
        } else if (pressed && isTouch == touch && (!touch || finger == ev.tfinger.fingerID)) {
            skipping = inside;
            pressed = false;
        }
        hintUntil = SDL_GetTicks() + 3000;
    }
    Result prepare(SDL_GPUCommandBuffer *cmd, WildUI &ui, int w, int h, bool ready) {
        changeTime(SDL_GetTicksNS());
        if (!skipping && (stream.failed() || (!started && waiting > 10.)))
            return Result::failed;
        if (skipping || (started && stream.ended() && age >= stream.duration())) {
            if (audio)
                audio.reset();
            if (ready)
                return Result::finished;
            ui.sprite("button", w * .5f - 128, h - 72, 256, 46);
            ui.text(english ? "Preparing your world..." : "Preparando tu mundo...", w * .5f, h - 49.f, 18,
                    std::min(w * .85f, 230.f));
        } else {
            const bool waitingAudio =
                pending.valid() && pending.wait_for(std::chrono::seconds(0)) != std::future_status::ready;
            const std::uint8_t *frame = nullptr;
            if (!waitingAudio && stream.poll(age, frame)) {
                if (!video.uploadFrame(cmd, frame))
                    return Result::failed;
                if (!started) {
                    if (pending.valid())
                        audio = pending.get();
                    started = true;
                    last = SDL_GetTicksNS();
                    hintUntil = SDL_GetTicks() + 3000;
                    if (audio && !frozen && !SDL_ResumeAudioStreamDevice(audio->stream))
                        audio.reset();
                    SDL_Log("Opening started 1280x720 audio=%d", withAudio());
                }
            }
            if (started && (pressed || SDL_GetTicks() < hintUntil)) {
                const float gap = inset(w, h);
                ui.sprite("button", w - gap - 116, h - gap - 46, 116, 46, 0xffffffda);
                ui.text(english ? "Skip" : "Omitir", w - gap - 58, h - gap - 23, 18, 91);
            }
        }
        if (width != w || height != h || (started && vertices.size() == 6)) {
            width = w;
            height = h;
            vertices.clear();
            quad(0, 0, float(w), float(h), true);
            if (started) {
                const float scale = std::min(w / 1280.f, h / 720.f);
                quad((w - scale * 1280) / 2, (h - scale * 720) / 2, scale * 1280, scale * 720, false);
            }
            if (!video.prepare(cmd, vertices))
                return Result::failed;
        }
        return Result::playing;
    }
    void draw(SDL_GPUCommandBuffer *cmd, SDL_GPURenderPass *pass, int w, int h) const {
        if (started)
            video.draw(cmd, pass, w, h);
    }
};
