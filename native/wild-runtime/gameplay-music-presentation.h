#pragma once
#include "gameplay-music-intent.h"
#include "gameplay-mix-window.h"
#include "gameplay-music-player.h"
#include "gameplay-music-interventions.h"
#include "gameplay-music-wrap.h"
#include <array>
#include <filesystem>
#include <limits>
#include <stdexcept>

// Presentation adapter. The caller owns a dedicated queue across world sessions
// and destroys it only outside the presentation loop. prepare() is an explicit
// loading step, never called by update().
class GameplayMusicPresentation {
  public:
    struct Confirmed {
        bool active, enabled, suspended;
        int day;
        double time;
        bool raid;
        float gain;
    };
    explicit GameplayMusicPresentation(GameplayMixQueue &q, bool rampMode = false)
        : player_(q), rampMode_(rampMode) {}
    void prepare(const std::filesystem::path &directory) {
        if (open_)
            throw std::logic_error("prepare while playing");
        // Android mounts the index inside an asset pack. Use the same
        // bounded resource reader as the mixer on every platform.
        const auto j = loadGameplayMusicIndex(directory);
        std::array<Bank, 2> ready;
        for (int n = 0; n < 2; ++n) {
            const auto &b = j.at("packs").at(n ? "b" : "a");
            for (const auto &w : b.at("tracks").at(0).at("windows"))
                ready[n].ranges.push_back({w.at("startSample"), w.at("endSample")});
            std::vector<gameplay_wrap::Range> ranges;
            for (auto w : ready[n].ranges)
                ranges.push_back({w.start, w.end});
            const auto &sections = b.at("source").at("navigation").at("sections");
            if (!sections.is_array() || sections.empty())
                throw std::runtime_error("missing final music section");
            const auto &last = sections.back();
            auto plan = gameplay_wrap::plan(ranges, last.at("start"), last.at("end"));
            if (plan.fadeFrames > plan.duration / 2)
                throw std::runtime_error("unsupported music fade");
            ready[n].fade = plan.fadeFrames;
            if (rampMode_) {
                const auto &tracks = b.at("tracks");
                if (!tracks.is_array() || tracks.size() != gameplay_scene::tracks)
                    throw std::runtime_error("invalid music tracks");
                for (size_t i = 0; i < gameplay_scene::tracks; ++i)
                    if (tracks.at(i).at("id") != "s" + std::to_string(i))
                        throw std::runtime_error("invalid music track id");
                const auto &p = b.at("policy");
                auto &policy = ready[n].policy;
                policy = {p.at("bpm"), p.at("gridOffset"), p.at("quantize"), p.at("fade"), {}};
                for (const auto &anchor : p.at("anchors")) {
                    const std::string id = anchor.get<std::string>();
                    if (id.size() != 2 || id[0] != 's' || id[1] < '0' || id[1] > '9')
                        throw std::runtime_error("invalid anchor");
                    policy.anchor[size_t(id[1] - '0')] = true;
                }
                const char *names[] = {"day", "night", "attack"};
                for (size_t scene = 0; scene < 3; ++scene) {
                    const auto &v = p.at("levels").at(names[scene]);
                    if (!v.is_array() || v.size() != gameplay_scene::tracks)
                        throw std::runtime_error("invalid music levels");
                    for (size_t i = 0; i < gameplay_scene::tracks; ++i)
                        ready[n].levels[scene][i] = v.at(i).get<double>();
                    gameplay_scene::RampPlan check(policy, ready[n].levels[scene], 0);
                }
            }
        }
        banks_ = std::move(ready);
        cues_.prepare(directory);
        prepared_ = true;
        error_.clear();
    }
    // Call once per frame with confirmed authoritative state. Returns false on an
    // audio failure; no retry on every frame. Disable/leave resets the failure latch.
    bool update(const Confirmed &state) { return update(state, GameplayMusicFrame{}); }
    bool update(const Confirmed &state, const GameplayMusicFrame &facts) {
        if (facts.session != worldSession_ || !state.active) {
            leave();
            worldSession_ = facts.session;
        }
        if (state.active && facts.session && !failed_) {
            const auto clock = player_.audibleClock();
            const auto &bank = banks_[pack_ == 'b'];
            const char projected = state.day % 2 ? 'a' : 'b';
            const auto delay = clock.buffered && !state.suspended && projected == pack_
                                   ? gameplay_cues::beatDelay(pack_, clock.cursor, clock.buffered,
                                                              bank.ranges, bank.fade) : 0u;
            cues_.update(facts, state.day, state.raid, state.enabled, state.gain,
                         clock.buffered ? pack_ : 0, delay);
        }
        auto change = projection_.update(state.active, state.enabled, state.suspended, state.day, state.time,
                                         state.raid, state.gain);
        if (!state.active || !state.enabled) {
            if (open_)
                player_.close();
            open_ = false;
            failed_ = false;
            error_.clear();
            return true;
        }
        if (failed_)
            return false;
        if (!prepared_) {
            failed_ = true;
            error_ = "music not prepared";
            return false;
        }
        if (change && change->playing) {
            const auto &i = change->intent;
            // Give the background bed more room beside field effects. Keep
            // the slider endpoints and the gain of independent cues intact.
            const float bedGain = i.gain <= .55f ? i.gain * (.70f / .55f)
                                                 : 1.f - (1.f - i.gain) * (.30f / .45f);
            const std::string scene = sceneName(i.scene);
            if (!open_ || i.pack != pack_) {
                // A dawn handoff resets the cursor before the night probe exits.
                // Keep the outgoing deck's counters in opt-in traces only.
                if (open_ && SDL_getenv("WG_FRAME_TRACE")) {
                    const auto previous = player_.stats();
                    SDL_Log("WG_MUSIC_HANDOFF bank=%c scene=%s frames=%llu windows=%zu", pack_,
                            previous.scene.c_str(), static_cast<unsigned long long>(previous.cursor),
                            previous.submittedWindows);
                }
                player_.close();
                open_ = false;
                if (session_ == std::numeric_limits<uint64_t>::max()) {
                    failed_ = true;
                    error_ = "music session id exhausted";
                    return false;
                }
                auto &bank = banks_[i.pack == 'a' ? 0 : 1];
                if (!player_.open(
                        ++session_, std::string(1, i.pack), scene, bank.ranges, bedGain, bank.fade, 0,
                        rampMode_ ? std::optional<gameplay_scene::RampPlan>(gameplay_scene::RampPlan(
                                        bank.policy, bank.levels[sceneIndex(i.scene)], 0))
                                  : std::nullopt)) {
                    failed_ = true;
                    const auto reason = player_.stats().error;
                    error_ = reason.empty() ? "could not open gameplay music" : reason;
                    return false;
                }
                open_ = true;
                pack_ = i.pack;
                if (facts.session && cues_.available()) {
                    cues_.ducker.reset();
                    if (!player_.postmix(gameplay_cues::Ducker::mix, &cues_.ducker))
                        SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Gameplay ducking: %s", SDL_GetError());
                }
                player_.pause(i.paused);
            } else {
                player_.volume(bedGain);
                player_.pause(i.paused);
                if (!(rampMode_ ? player_.sceneRamp(scene,
                                                    banks_[i.pack == 'a' ? 0 : 1].levels[sceneIndex(i.scene)])
                                : player_.scene(scene))) {
                    failed_ = true;
                    error_ = "music scene request failed";
                    player_.close();
                    open_ = false;
                    return false;
                }
            }
        }
        if (open_) {
            player_.pump();
            if (player_.failed()) {
                failed_ = true;
                error_ = player_.stats().error;
                player_.close();
                open_ = false;
                return false;
            }
        }
        return true;
    }
    void leave() {
        projection_.update(false, false, false, 1, 0, false, 0);
        if (open_)
            player_.close();
        cues_.leave();
        worldSession_ = 0;
        open_ = false;
        failed_ = false;
        error_.clear();
    }
    GameplayMusicPlayer::Stats stats() { return player_.stats(); }
    gameplay_cues::Interventions::Stats cueStats() { return cues_.stats(); }
    bool replacesAlert() const { return cues_.replacesAlert(); }
    bool replacesRetreat() const { return cues_.replacesRetreat(); }
    const std::string &error() const { return error_; }

  private:
    struct Bank {
        std::vector<GameplayMusicPlayer::Range> ranges;
        uint64_t fade = 0;
        gameplay_scene::Policy policy{};
        std::array<gameplay_scene::Levels, 3> levels{};
    };
    static size_t sceneIndex(GameplayMusicIntent::Scene s) {
        switch (s) {
        case GameplayMusicIntent::Scene::day:
            return 0;
        case GameplayMusicIntent::Scene::night:
            return 1;
        case GameplayMusicIntent::Scene::attack:
            return 2;
        }
        throw std::logic_error("invalid scene");
    }
    static const char *sceneName(GameplayMusicIntent::Scene s) {
        switch (s) {
        case GameplayMusicIntent::Scene::day:
            return "day";
        case GameplayMusicIntent::Scene::night:
            return "night";
        case GameplayMusicIntent::Scene::attack:
            return "attack";
        }
        throw std::logic_error("invalid scene");
    }
    GameplayMusicProjection projection_;
    // Outlive the base device's postmix callback, including on exceptions.
    gameplay_cues::Interventions cues_;
    GameplayMusicPlayer player_;
    uint64_t worldSession_ = 0;
    std::array<Bank, 2> banks_;
    uint64_t session_ = 0;
    char pack_ = 0;
    bool prepared_ = false, open_ = false, failed_ = false;
    bool rampMode_ = false;
    std::string error_;
};
