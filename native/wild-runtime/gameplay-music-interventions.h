#pragma once
#include "gameplay-music-voice.h"

namespace gameplay_cues {
class Interventions {
    std::unique_ptr<Library> library_;
    Voice voice_;
    Selection selection_;
    struct Request {
        Cue cue = Cue::none;
        char pack = 0;
    } waiting_;
    bool replaceAlert_ = false, replaceRetreat_ = false, wasResult_ = false;
    char audible_ = 0, emittedBank_ = 0;
    Cue emitted_ = Cue::none;
    uint64_t played_ = 0;

  public:
    Ducker ducker;
    void prepare(const std::filesystem::path &directory) {
        library_.reset();
        try {
            if (!wild::resource::available(directory / "cortes.json")) return;
            library_ = std::make_unique<Library>(directory);
            library_->preload('a', false);
        } catch (const std::exception &e) {
            SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Gameplay cues unavailable: %s", e.what());
            library_.reset();
        }
    }
    void leave() {
        voice_.close();
        waiting_ = {};
        selection_ = {};
        wasResult_ = replaceAlert_ = replaceRetreat_ = false;
        audible_ = emittedBank_ = 0;
        emitted_ = Cue::none;
        played_ = 0;
        ducker.target.store(1.f, std::memory_order_relaxed);
    }
    bool available() const { return bool(library_); }
    bool replacesAlert() const { return replaceAlert_; }
    bool replacesRetreat() const { return replaceRetreat_; }
    struct Stats {
        Cue current, last;
        char bank;
        uint64_t played;
        size_t position;
        float baseTarget;
    };
    Stats stats() {
        const auto v = voice_.state();
        return {v.cue, emitted_, emittedBank_, played_, v.position, ducker.target.load()};
    }

    // Sample the outgoing deck *before* projecting the new day. Hiring may
    // change the index to B before even a single frame of B has been heard.
    void update(const GameplayMusicFrame &f, int day, bool raid, bool enabled, float volume,
                char playing, uint32_t beat) {
        replaceAlert_ = replaceRetreat_ = false;
        if (!library_) return;
        if (playing) audible_ = playing;
        const char pack = audible_ ? audible_ : day % 2 ? 'a' : 'b';
        const bool audible = enabled && volume > 0;
        const bool leftResult = wasResult_ && !f.result;
        wasResult_ = f.result;
        if (!audible || f.cinematic) {
            waiting_ = {};
            voice_.close();
            ducker.target.store(1.f, std::memory_order_relaxed);
            selection_.choose(f, pack, raid, Cue::none, audible);
            return;
        }
        auto current = voice_.state().cue;
        if (waiting_.cue == Cue::ready && !f.awakeningReady) waiting_ = {};
        if (result(waiting_.cue) && (leftResult || f.postgame)) waiting_ = {};
        if (!voice_.update(f.paused, volume)) {
            waiting_ = {};
            ducker.target.store(1.f, std::memory_order_relaxed);
            selection_.choose(f, pack, raid, Cue::none, false);
            return;
        }
        const auto next = selection_.choose(f, pack, raid,
                                            waiting_.cue != Cue::none ? waiting_.cue : current, true);
        if (result(current) && (leftResult || f.postgame) && next != Cue::postgame) {
            voice_.close();
            current = Cue::none;
        }
        if (next != Cue::none && !(f.paused && (danger(next) || next == Cue::retreat)))
            waiting_ = {next, pack};
        // There is no playlist. Only the single winning phrase may wait for
        // a cold bank. Never defer a danger signal behind disk I/O: preserve
        // the host's normal immediate SFX when the music cannot replace it.
        const char loading = waiting_.cue == Cue::none ? pack : waiting_.pack;
        library_->preload(loading, (f.completedNights >= 99 && !f.postgame) ||
                                   waiting_.cue == Cue::victory);
        if (waiting_.cue != Cue::none) {
            const auto c = waiting_.cue;
            const auto sound = library_->find(loading, c);
            if (sound && *sound) {
                const auto wait = warning(c) || result(c) || f.hiring || f.paused || loading != playing
                                      ? 0u : beat;
                if (voice_.play(c, loading, *sound, wait)) {
                    current = emitted_ = c;
                    emittedBank_ = loading;
                    ++played_;
                    replaceAlert_ = c == Cue::raid;
                    replaceRetreat_ = c == Cue::retreat;
                } else current = Cue::none;
            }
            if (sound || danger(c) || c == Cue::retreat) waiting_ = {};
        }
        ducker.target.store(duck(current), std::memory_order_relaxed);
    }
};
} // namespace gameplay_cues
