#define SDL_MAIN_HANDLED
#include "gameplay-mix-queue.h"
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <array>
#include <atomic>
#include <cmath>
#include <iostream>
#include <stdexcept>

// This TU is a standalone executable. Interpose *only* at creation and
// registration to observe both logical SDL devices. All opens, postmixes,
// source decoding, stream writes, gains and clocks are the production ones.
namespace monitor {
enum Phase { other, before, during, after, crossing, phases };
struct Measurements {
    uint64_t frames = 0, zeros = 0, longestZeros = 0;
    double inputEnergy = 0, outputEnergy = 0;
    float peak[2]{}, previous[2]{}, jump = 0;
    bool bad = false;

    void input(const float *pcm, int n) {
        for (int i = 0; i < n; ++i) inputEnergy += double(pcm[i]) * pcm[i];
    }
    void output(const float *pcm, int n) {
        for (int i = 0; i < n; i += 2) {
            for (int ch = 0; ch < 2; ++ch) {
                const float v = pcm[i + ch];
                if (!std::isfinite(v) || std::abs(v) >= 1.f) bad = true;
                peak[ch] = std::max(peak[ch], std::abs(v));
                if (frames) jump = std::max(jump, std::abs(v - previous[ch]));
                previous[ch] = v;
                outputEnergy += double(v) * v;
            }
            zeros = pcm[i] == 0.f && pcm[i+1] == 0.f ? zeros + 1 : 0;
            longestZeros = std::max(longestZeros, zeros);
            ++frames;
        }
    }
    double attenuation() const { return inputEnergy > 0 ? std::sqrt(outputEnergy / inputEnergy) : -1.; }
    bool signal() const {
        return frames >= 4800 && peak[0] > .0001f && peak[1] > .0001f &&
               outputEnergy > double(frames) * 1e-9;
    }
};
struct Tap {
    std::atomic<int> &phase;
    SDL_AudioPostmixCallback original = nullptr;
    void *owner = nullptr;
    std::array<Measurements, phases> section{};
    Measurements total{};
    bool invalidFormat = false;
    explicit Tap(std::atomic<int> &p) : phase(p) {}
    static void SDLCALL post(void *context, const SDL_AudioSpec *spec, float *pcm, int bytes) {
        auto &tap = *static_cast<Tap *>(context);
        auto &m = tap.section[size_t(tap.phase.load(std::memory_order_relaxed))];
        const bool ok = spec->channels == 2 && spec->freq == 48000 && bytes > 0 && bytes % 8 == 0;
        const int n = bytes / int(sizeof(float));
        if (ok) m.input(pcm, n);
        else tap.invalidFormat = true;
        if (tap.original) tap.original(tap.owner, spec, pcm, bytes);
        if (ok) {
            m.output(pcm, n);
            tap.total.output(pcm, n);
        }
    }
};
struct Capture {
    std::atomic<int> phase{other};
    Tap base{phase}, cue{phase};
    SDL_AudioDeviceID baseId = 0, cueId = 0;
};
// Only the presentation thread opens streams and installs callbacks. Inside
// the callback, use SDL's own userdata and fixed storage for each device.
static thread_local Capture *active = nullptr;
static SDL_AudioStream *open(SDL_AudioDeviceID id, const SDL_AudioSpec *spec,
                             SDL_AudioStreamCallback callback, void *owner) {
    auto *s = SDL_OpenAudioDeviceStream(id, spec, callback, owner);
    if (!s || !active) return s;
    if (callback) {
        active->cueId = SDL_GetAudioStreamDevice(s);
        if (!SDL_SetAudioPostmixCallback(active->cueId, Tap::post, &active->cue)) {
            SDL_DestroyAudioStream(s);
            return nullptr;
        }
    } else active->baseId = SDL_GetAudioStreamDevice(s);
    return s;
}
static bool install(SDL_AudioDeviceID id, SDL_AudioPostmixCallback original, void *owner) {
    if (!active || active->baseId != id || !original)
        return SDL_SetAudioPostmixCallback(id, original, owner);
    active->base.original = original;
    active->base.owner = owner;
    return SDL_SetAudioPostmixCallback(id, Tap::post, &active->base);
}
} // namespace monitor
#define SDL_OpenAudioDeviceStream monitor::open
#define SDL_SetAudioPostmixCallback monitor::install
#include "gameplay-music-presentation.h"
#undef SDL_SetAudioPostmixCallback
#undef SDL_OpenAudioDeviceStream

namespace {
using namespace monitor;
using gameplay_cues::Cue;

void check(bool value, const char *why) {
    if (!value) throw std::runtime_error(why);
}

void evaluate(const Capture &c, Cue expected) {
    check(c.baseId && c.cueId && c.baseId != c.cueId && c.base.original,
          "expected two distinct SDL logical devices and production ducking");
    check(!c.base.invalidFormat && !c.cue.invalidFormat, "expected 48 kHz stereo dummy output");
    const auto &b = c.base.section;
    const auto &v = c.cue.section;
    const auto &base = c.base.total;
    const auto &voice = c.cue.total;
    // Independent peak times. This is an upper bound for the music bus,
    // not a fabricated aligned recording of two asynchronous callbacks.
    const float bound = std::max(base.peak[0] + voice.peak[0], base.peak[1] + voice.peak[1]);
    std::cout << " peakBase=" << std::max(base.peak[0], base.peak[1])
              << " peakCue=" << std::max(voice.peak[0], voice.peak[1])
              << " bound=" << bound << " duck=" << b[during].attenuation()
              << " spliceZeros=" << b[crossing].longestZeros
              << " maxStep=" << std::max(base.jump, voice.jump) << std::endl;
    check(!base.bad && !voice.bad && bound < .98f, "nonfinite or insufficient headroom");
    check(base.jump < .85f && voice.jump < .85f, "large single-sample discontinuity");
    check(b[before].signal() && b[during].signal() && b[after].signal() && b[crossing].signal(),
          "silent stereo base or missing observation");
    check(v[during].signal(), "silent stereo intervention");
    for (auto part : {before, after}) {
        check(v[part].frames >= 4800 && v[part].peak[0] < 1e-6f && v[part].peak[1] < 1e-6f,
              "noise outside the intervention");
        check(std::abs(b[part].attenuation() - 1.) < .002, "base did not recover");
    }
    check(std::abs(b[during].attenuation() - gameplay_cues::duck(expected)) < .002,
          "wrong measured gain during intervention");
    check(b[crossing].longestZeros < 4800, "100 ms dropout at Opus window boundary");
}

// Start each scene independently. A real progressive day->attack transition
// can have prequeued day windows: its label alone would not prove attack audio.
void run(const std::filesystem::path &directory, uint64_t boundary, int day, bool raid, bool ramps) {
    Capture capture; // outlives both streams, even during exception unwinding
    active = &capture;
    const char bank = day == 1 ? 'a' : 'b';
    const auto expected = raid ? Cue::raid : Cue::founded;
    const std::string scene = raid ? "attack" : "day";
    std::cout << "real bank=" << bank << " scene=" << scene << " ramps=" << ramps << std::flush;
    GameplayMixQueue queue(directory);
    GameplayMusicPresentation music(queue, ramps);
    music.prepare(directory);
    GameplayMusicPresentation::Confirmed state{true, true, true, day, 100., raid, 1.f};
    GameplayMusicFrame facts;
    facts.session = 1;
    facts.baseline = 33;
    facts.paused = true;
    const uint64_t deadline = SDL_GetTicks() + 20000;
    uint64_t cursor = 0;
    auto pump = [&] {
        facts.nowMs = SDL_GetTicks();
        if (!music.update(state, facts)) throw std::runtime_error(music.error());
        const auto s = music.stats();
        check(s.error.empty() && s.scene == scene && s.queuedWindows <= 2, "wrong base scene or queue");
        check(s.cursor >= cursor, "base cursor regressed");
        cursor = s.cursor;
        check(SDL_GetTicks() < deadline, "real Opus timeout");
        SDL_Delay(3);
    };
    auto until = [&](uint64_t frame) {
        while (cursor < frame) pump();
    };
    do { pump(); } while (music.stats().queuedWindows < 2);
    check(cursor == 0, "base clock advanced during initial pause");
    state.suspended = facts.paused = false;
    until(7680);
    capture.phase = before;
    until(18240);
    capture.phase = other;
    facts.events = {{34, raid ? "RaidSpawned" : "VillageFounded", raid ? "r1" : "v1"}};
    pump();
    if (raid) check(music.replacesAlert(), "alert was not admitted");
    while (music.cueStats().position < 9600) pump();
    check(music.cueStats().current == expected && music.cueStats().bank == bank,
          "wrong playing cue or bank");
    capture.phase = during;
    until(cursor + 28800);
    capture.phase = other;
    facts.paused = state.suspended = true;
    pump();
    const auto stopped = cursor;
    const auto frozen = music.cueStats().position;
    SDL_Delay(85);
    pump();
    check(frozen && cursor == stopped && music.cueStats().position == frozen, "pause drift");
    facts.paused = state.suspended = false;
    while (music.cueStats().current != Cue::none) pump();
    check(cursor > stopped && music.cueStats().played == 1, "resume stalled or duplicate event");
    // Discard the device's last block and the 350 ms recovery before
    // judging the quiet voice and the unattenuated base.
    until(cursor + 21600);
    capture.phase = after;
    until(cursor + 9600);
    check(cursor + 4800 < boundary, "observation missed first Opus boundary");
    until(boundary - 4800);
    capture.phase = crossing;
    until(boundary + 12000);
    capture.phase = other;
    check(music.stats().submittedWindows >= 2 && music.cueStats().played == 1,
          "second window missing or stale event replayed");
    music.leave();
    queue.shutdown();
    active = nullptr;
    // Read callback-owned measurements only after closing both devices.
    evaluate(capture, expected);
}
} // namespace

int main(int argc, char **argv) {
    try {
        check(argc == 2, "expected gameplay-music directory");
        SDL_SetMainReady();
        SDL_SetHintWithPriority(SDL_HINT_AUDIO_DRIVER, "dummy", SDL_HINT_OVERRIDE);
        SDL_SetHintWithPriority(SDL_HINT_AUDIO_FREQUENCY, "48000", SDL_HINT_OVERRIDE);
        SDL_SetHintWithPriority(SDL_HINT_AUDIO_CHANNELS, "2", SDL_HINT_OVERRIDE);
        check(SDL_Init(SDL_INIT_AUDIO), "SDL audio unavailable");
        check(SDL_GetCurrentAudioDriver() && std::string(SDL_GetCurrentAudioDriver()) == "dummy",
              "expected SDL dummy driver");
        const auto directory = std::filesystem::u8path(argv[1]);
        const auto index = loadGameplayMusicIndex(directory);
        for (int day : {1, 2}) {
            const auto &windows = index.at("packs").at(day == 1 ? "a" : "b")
                                       .at("tracks").at(0).at("windows");
            const auto end = windows.at(0).at("endSample").get<uint64_t>();
            check(windows.size() >= 2 && end == windows.at(1).at("startSample").get<uint64_t>(),
                  "missing contiguous Opus windows");
            for (bool ramps : {false, true})
                for (bool raid : {false, true}) run(directory, end, day, raid, ramps);
        }
        SDL_Quit();
        return 0;
    } catch (const std::exception &e) {
        monitor::active = nullptr;
        std::cerr << "FAIL: " << e.what() << " SDL: " << SDL_GetError() << "\n";
        SDL_Quit();
        return 1;
    }
}
