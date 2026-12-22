#pragma once
#include "gameplay-music-intent.h"
#include "gameplay-music-player.h"
#include "gameplay-music-wrap.h"
#include <array>
#include <filesystem>
#include <fstream>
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
    explicit GameplayMusicPresentation(GameplayMixQueue &q) : player_(q) {}
    void prepare(const std::filesystem::path &directory) {
        if (open_)
            throw std::logic_error("prepare while playing");
        const auto file = directory / "index.json";
        if (std::filesystem::file_size(file) > 4u * 1024 * 1024)
            throw std::runtime_error("music index too large");
        std::ifstream in(file);
        if (!in)
            throw std::runtime_error("music index unavailable");
        auto j = nlohmann::json::parse(in);
        if (j.at("version") != 1 || j.at("codec") != "mp3")
            throw std::runtime_error("invalid music index");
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
        }
        banks_ = std::move(ready);
        prepared_ = true;
        error_.clear();
    }
    // Call once per frame with confirmed authoritative state. Returns false on an
    // audio failure; no retry on every frame. Disable/leave resets the failure latch.
    bool update(const Confirmed &state) {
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
            const std::string scene = sceneName(i.scene);
            if (!open_ || i.pack != pack_) {
                player_.close();
                open_ = false;
                if (session_ == std::numeric_limits<uint64_t>::max()) {
                    failed_ = true;
                    error_ = "music session id exhausted";
                    return false;
                }
                auto &bank = banks_[i.pack == 'a' ? 0 : 1];
                if (!player_.open(++session_, std::string(1, i.pack), scene, bank.ranges, i.gain,
                                  bank.fade)) {
                    failed_ = true;
                    const auto reason = player_.stats().error;
                    error_ = reason.empty() ? "could not open gameplay music" : reason;
                    return false;
                }
                open_ = true;
                pack_ = i.pack;
                player_.pause(i.paused);
            } else {
                player_.volume(i.gain);
                player_.pause(i.paused);
                if (!player_.scene(scene)) {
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
        open_ = false;
        failed_ = false;
        error_.clear();
    }
    GameplayMusicPlayer::Stats stats() { return player_.stats(); }
    const std::string &error() const { return error_; }

  private:
    struct Bank {
        std::vector<GameplayMusicPlayer::Range> ranges;
        uint64_t fade = 0;
    };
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
    GameplayMusicPlayer player_;
    std::array<Bank, 2> banks_;
    uint64_t session_ = 0;
    char pack_ = 0;
    bool prepared_ = false, open_ = false, failed_ = false;
    std::string error_;
};
