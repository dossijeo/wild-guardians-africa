#pragma once
#include "gameplay-mix-queue.h"
#include "gameplay-loop-schedule.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <deque>
#include <string>
#include <vector>

// Presentation-owned prototype. Queue is exclusively owned by this player while open.
// SDL input is 48 kHz, stereo S16. No mixing or decoding runs in SDL's callback.
class GameplayMusicPlayer {
  public:
    using Range = gameplay_loop::Range;
    enum class Status { idle, buffering, playing, ended, failed };
    struct Stats {
        Status status;
        size_t queuedWindows, submittedWindows, lastWindow;
        uint64_t cursor;
        float gain;
        std::string error, scene, pendingScene;
    };
    explicit GameplayMusicPlayer(GameplayMixQueue &q) : queue_(q) {}
    GameplayMusicPlayer(const GameplayMusicPlayer &) = delete;
    GameplayMusicPlayer &operator=(const GameplayMusicPlayer &) = delete;
    ~GameplayMusicPlayer() { close(); }
    bool open(uint64_t session, const std::string &pack, const std::string &scene,
              const std::vector<Range> &layout, float gain, uint64_t fadeFrames = 0, uint64_t startFrame = 0,
              std::optional<gameplay_scene::RampPlan> ramp = std::nullopt) {
        close();
        if (ramp && startFrame)
            return false;
        if (!valid(pack, scene, layout) || !std::isfinite(gain) || gain < 0 || gain > 1 ||
            startFrame >= layout.back().end || fadeFrames > gameplay_wrap::maxFade ||
            fadeFrames > layout.back().end / 2 || !queue_.begin(session))
            return false;
        session_ = session;
        pack_ = pack;
        scene_ = scene;
        ranges_ = layout;
        gain_ = gain;
        SDL_AudioSpec spec{SDL_AUDIO_S16, 2, 48000};
        stream_ = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, nullptr, nullptr);
        if (!stream_) {
            error_ = std::string("audio device: ") + SDL_GetError();
            queue_.retire(session_);
            session_ = 0;
            return false;
        }
        if (!SDL_SetAudioStreamGain(stream_, gain_)) {
            close();
            return false;
        }
        status_ = Status::buffering;
        origin_ = startFrame;
        fade_ = fadeFrames;
        ramp_ = std::move(ramp);
        submittedFrames_ = 0;
        submittedWindows_ = 0;
        lastWindow_ = 0;
        return requestNext();
    }
    void close() {
        if (session_)
            queue_.retire(session_);
        session_ = ticket_ = 0;
        if (stream_)
            SDL_DestroyAudioStream(stream_);
        stream_ = nullptr;
        ranges_.clear();
        segments_.clear();
        status_ = Status::idle;
        error_.clear();
        submittedFrames_ = 0;
        started_ = paused_ = false;
        pendingScene_.clear();
        ramp_.reset();
    }
    bool scene(const std::string &value) {
        if (!session_ || !validScene(value) || status_ == Status::failed || status_ == Status::ended)
            return false;
        if (ramp_)
            return false; // Use sceneRamp with explicit target levels.
        if (value == pendingScene_)
            return true;
        if (pendingScene_.empty() && value == scene_)
            return true;
        if (value == scene_) {
            pendingScene_.clear();
            ticket_ = 0;
            return true;
        }
        pendingScene_ = value;
        error_.clear();
        return requestTransition(position());
    }
    bool sceneRamp(const std::string &value, const gameplay_scene::Levels &levels) {
        if (!ramp_ || !session_ || !validScene(value) || status_ == Status::failed ||
            status_ == Status::ended)
            return false;
        // Each pack assigns one fixed set of levels per scene. Repeated HUD updates must not
        // supersede a mix already in flight.
        if (value == scene_)
            return true;
        auto next = *ramp_;
        next.transition(levels, double(origin_ + submittedFrames_) / 48000.);
        ramp_ = std::move(next);
        scene_ = value;
        pendingScene_.clear();
        ticket_ = 0;
        return segments_.size() < 2 ? requestNext() : true;
    }
    void volume(float gain) {
        if (!std::isfinite(gain) || gain < 0 || gain > 1 || !stream_)
            return;
        gain_ = gain;
        if (!SDL_SetAudioStreamGain(stream_, gain))
            fail("gain");
    }
    void pause(bool p) {
        if (!stream_ || p == paused_)
            return;
        paused_ = p;
        if (p) {
            if (!SDL_PauseAudioStreamDevice(stream_))
                fail("pause");
        } else if (started_ && !SDL_ResumeAudioStreamDevice(stream_))
            fail("resume");
    }
    void pump() {
        if (!session_ || !stream_ || status_ == Status::failed || status_ == Status::ended)
            return;
        const uint64_t cursor = position();
        if (status_ == Status::failed)
            return;
        while (!segments_.empty() && cursor >= segments_.front().end)
            segments_.pop_front();
        if (ticket_) {
            auto result = queue_.take();
            if (result) {
                const bool changing = !pendingScene_.empty();
                const std::string &expectedScene = changing ? pendingScene_ : scene_;
                if (result->ticket != ticket_ || result->key.session != session_ ||
                    result->key.pack != pack_ || result->key.scene != expectedScene ||
                    result->key.window != inflight_.window || result->key.wrap != inflight_.wrap) {
                    fail("unexpected result");
                    return;
                }
                ticket_ = 0;
                if (!result->window) {
                    if (!changing) {
                        fail(result->error.empty() ? "mix failed" : result->error);
                        return;
                    }
                    error_ = result->error.empty() ? "scene mix failed" : result->error;
                    pendingScene_.clear(); // Keep playing and resume ordinary prefetch.
                } else {
                    auto &w = *result->window;
                    const auto expected = ramp_ && !inflight_.wrap
                                              ? Range{inflight_.source.start + inflight_.offset,
                                                      inflight_.source.start + inflight_.offset +
                                                          (inflight_.end - inflight_.start)}
                                              : inflight_.source;
                    if (w.startFrame != expected.start || w.endFrame != expected.end ||
                        w.pcm.size() != (expected.end - expected.start) * 2) {
                        if (!changing) {
                            fail("invalid mixed range");
                            return;
                        }
                        error_ = "invalid scene range";
                        pendingScene_.clear();
                    } else if (changing) {
                        // Freeze briefly only after replacement has arrived; sample cursor once paused.
                        if (!paused_ && !SDL_PauseAudioStreamDevice(stream_)) {
                            fail("pause for scene");
                            return;
                        }
                        const auto stable = position();
                        if (status_ == Status::failed)
                            return;
                        if (stable < inflight_.start || stable >= inflight_.end) {
                            if (!paused_ && started_ && !SDL_ResumeAudioStreamDevice(stream_)) {
                                fail("resume scene wait");
                                return;
                            }
                            if (!fade_ && stable >= ranges_.back().end) {
                                pendingScene_.clear();
                            } else if (!requestTransition(stable))
                                return;
                        } else {
                            if (!SDL_ClearAudioStream(stream_)) {
                                fail("clear audio");
                                return;
                            }
                            scene_ = pendingScene_;
                            pendingScene_.clear();
                            error_.clear();
                            segments_.clear();
                            origin_ = stable;
                            submittedFrames_ = 0;
                            started_ = false;
                            if (!enqueue(w))
                                return;
                        }
                    } else {
                        if (ramp_ && !result->ramp) {
                            fail("missing ramp result");
                            return;
                        }
                        if (ramp_)
                            ramp_ = std::move(*result->ramp);
                        if (segments_.size() >= 2) {
                            fail("too many windows");
                            return;
                        }
                        if (!enqueue(w))
                            return;
                    }
                }
            }
        }
        if (!ticket_ && pendingScene_.empty() && segments_.size() < 2) {
            if (!requestNext())
                return;
        }
        if (!ticket_ && pendingScene_.empty() && !fade_ && segments_.empty() && started_)
            status_ = Status::ended;
    }
    bool failed() const noexcept { return status_ == Status::failed; }
    struct Clock {
        uint64_t cursor = 0, buffered = 0;
    };
    Clock audibleClock() {
        if (!stream_ || paused_ || status_ != Status::playing) return {};
        const auto cursor = position();
        return failed() ? Clock{} : Clock{cursor, origin_ + submittedFrames_ - cursor};
    }
    bool postmix(SDL_AudioPostmixCallback callback, void *owner) {
        return stream_ && SDL_SetAudioPostmixCallback(SDL_GetAudioStreamDevice(stream_), callback, owner);
    }
    Stats stats() {
        uint64_t cursor = stream_ ? position() : 0;
        return {status_,     segments_.size(), submittedWindows_,
                lastWindow_, cursor,           stream_ ? SDL_GetAudioStreamGain(stream_) : 0.f,
                error_,      scene_,           pendingScene_};
    }

  private:
    struct Segment {
        uint64_t end;
    };
    static bool validScene(const std::string &s) { return s == "day" || s == "night" || s == "attack"; }
    static bool valid(const std::string &p, const std::string &s, const std::vector<Range> &r) {
        if ((p != "a" && p != "b") || !validScene(s) || r.empty() || r.size() > 128 || r[0].start != 0)
            return false;
        uint64_t end = 0;
        for (auto x : r) {
            if (x.start != end || x.end <= x.start || x.end - x.start > 48000u * 7)
                return false;
            end = x.end;
        }
        return true;
    }
    uint64_t position() {
        const int bytes = SDL_GetAudioStreamQueued(stream_);
        if (bytes < 0 || uint64_t(bytes) > submittedFrames_ * 4) {
            fail("query audio queue");
            return origin_;
        }
        return origin_ + submittedFrames_ - (uint64_t(bytes) + 3) / 4;
    }
    bool requestTransition(uint64_t cursor) {
        if (status_ == Status::failed)
            return false;
        const auto slice = gameplay_loop::locate(ranges_, fade_, cursor);
        if (!slice) {
            pendingScene_.clear();
            ticket_ = 0;
            return false;
        }
        inflight_ = *slice;
        ticket_ = queue_.request({session_, pack_, pendingScene_, slice->window, slice->wrap});
        if (!ticket_) {
            error_ = "scene request rejected";
            pendingScene_.clear();
            return false;
        }
        return true;
    }
    bool enqueue(const GameplayMixWindow &w) {
        const auto begin = origin_ + submittedFrames_;
        if (begin < inflight_.start || begin >= inflight_.end) {
            fail("invalid playback interval");
            return false;
        }
        const auto skip = (ramp_ && !inflight_.wrap ? 0 : inflight_.offset) + (begin - inflight_.start);
        const size_t frames = size_t(inflight_.end - begin);
        if (skip + frames > w.pcm.size() / 2) {
            fail("invalid offset");
            return false;
        }
        if (!SDL_PutAudioStreamData(stream_, w.pcm.data() + skip * 2, int(frames * 4))) {
            fail("enqueue audio");
            return false;
        }
        submittedFrames_ += frames;
        segments_.push_back({inflight_.end});
        ++submittedWindows_;
        lastWindow_ = inflight_.window;
        if (!started_) {
            started_ = true;
            if (!paused_ && !SDL_ResumeAudioStreamDevice(stream_)) {
                fail("start audio");
                return false;
            }
        }
        status_ = Status::playing;
        if (!fade_ && inflight_.window + 1 == ranges_.size() && !SDL_FlushAudioStream(stream_)) {
            fail("flush audio");
            return false;
        }
        return true;
    }
    bool requestNext() {
        const auto slice = gameplay_loop::locate(ranges_, fade_, origin_ + submittedFrames_);
        if (!slice)
            return true;
        inflight_ = *slice;

        ticket_ = queue_.request(
            {session_, pack_, scene_, slice->window, slice->wrap,
             ramp_ ? slice->start : slice->start - slice->offset, ramp_,
             ramp_ && !slice->wrap ? slice->offset : 0,
             ramp_ && !slice->wrap ? std::optional<uint64_t>(slice->end - slice->start) : std::nullopt});
        if (!ticket_) {
            fail("request rejected");
            return false;
        }
        return true;
    }
    void fail(const std::string &message) {
        error_ = message;
        status_ = Status::failed;
        if (stream_) {
            SDL_PauseAudioStreamDevice(stream_);
            SDL_ClearAudioStream(stream_);
        }
        if (session_)
            queue_.retire(session_);
        session_ = ticket_ = 0;
        segments_.clear();
    }
    std::optional<gameplay_scene::RampPlan> ramp_;
    GameplayMixQueue &queue_;
    SDL_AudioStream *stream_ = nullptr;
    uint64_t session_ = 0, ticket_ = 0, origin_ = 0, submittedFrames_ = 0;
    std::string pack_, scene_, error_, pendingScene_;
    std::vector<Range> ranges_;
    std::deque<Segment> segments_;
    uint64_t fade_ = 0;
    gameplay_loop::Slice inflight_{};
    size_t submittedWindows_ = 0, lastWindow_ = 0;
    float gain_ = 0;
    bool started_ = false, paused_ = false;
    Status status_ = Status::idle;
};
