#pragma once
#include "gameplay-music-selection.h"
#include <SDL3/SDL.h>
#include <json.hpp>
#include <condition_variable>
#include <filesystem>
#include <fstream>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <thread>

namespace gameplay_cues {
struct Clip {
    std::unique_ptr<Uint8, decltype(&SDL_free)> bytes{nullptr, &SDL_free};
    size_t frames = 0;
    const int16_t *samples() const noexcept { return reinterpret_cast<const int16_t *>(bytes.get()); }
};
using Sound = std::shared_ptr<const Clip>;

// One resident set of shorts. An in-progress phrase can outlive a bank
// change; its PCM remains owned by the voice until the next handoff.
class Library {
    struct File {
        std::filesystem::path path;
        uint32_t frames = 0;
    };
    static constexpr size_t count = size_t(Cue::count);
    std::array<std::array<File, count>, 2> index_{};
    std::array<Sound, count> sounds_{};
    std::array<bool, count> loaded_{};
    std::mutex mutex_;
    std::condition_variable cv_;
    std::thread thread_;
    bool stop_ = false, pending_ = false, final_ = false;
    char pack_ = 0;

    static Sound load(const File &file) {
        const auto size = std::filesystem::file_size(file.path);
        if (size < file.frames * 4 || size > file.frames * 4 + 65536)
            throw std::runtime_error("invalid WAV length");
        SDL_AudioSpec spec{};
        Uint8 *data = nullptr;
        Uint32 bytes = 0;
        auto out = std::make_shared<Clip>();
        if (!SDL_LoadWAV(file.path.u8string().c_str(), &spec, &data, &bytes))
            throw std::runtime_error(SDL_GetError());
        out->bytes.reset(data);
        if (spec.freq != 48000 || spec.channels != 2 || spec.format != SDL_AUDIO_S16LE ||
            !data || bytes != file.frames * 4)
            throw std::runtime_error("expected 48 kHz stereo PCM16 with indexed frame count");
        out->frames = file.frames;
        return out;
    }
    void run() {
        std::unique_lock<std::mutex> lock(mutex_);
        for (;;) {
            cv_.wait(lock, [this] { return stop_ || pending_; });
            if (stop_) return;
            pending_ = false;
            const char bank = pack_;
            // Load danger signals first. Publish individual clips as they arrive.
            const auto one = [&](Cue cue) {
                const size_t i = size_t(cue);
                if (stop_ || bank != pack_ || loaded_[i] || (cue == Cue::victory && !final_))
                    return;
                lock.unlock();
                Sound sound;
                try {
                    sound = load(index_[bank == 'b'][i]);
                } catch (const std::exception &e) {
                    SDL_LogWarn(SDL_LOG_CATEGORY_AUDIO, "Gameplay cue %c/%s: %s", bank, ids[i], e.what());
                }
                lock.lock();
                if (bank == pack_) {
                    sounds_[i] = std::move(sound);
                    loaded_[i] = true;
                }
            };
            for (auto c : {Cue::raid, Cue::wave, Cue::threat, Cue::destroyed, Cue::retreat, Cue::victory})
                one(c);
            for (size_t i = 1; i < count; ++i) one(Cue(i));
        }
    }

  public:
    explicit Library(const std::filesystem::path &directory) {
        const auto path = directory / "cortes.json";
        if (std::filesystem::file_size(path) > 1024 * 1024)
            throw std::runtime_error("oversized cue manifest");
        std::ifstream input(path);
        const auto root = nlohmann::json::parse(input);
        if (root.at("version") != 1 || root.at("canales") != 2 || root.at("sample_rate") != 48000 ||
            root.at("formato") != "WAV PCM16" || root.at("bpm").at("A") != bpm('a') ||
            root.at("bpm").at("B") != bpm('b') || !root.at("cortes").is_array())
            throw std::runtime_error("invalid cue manifest");
        for (const auto &item : root.at("cortes")) {
            const std::string id = item.at("id");
            if (id == "WG_05") continue; // existing farm-entry SFX, never a new sound
            const auto it = std::find(ids.begin() + 1, ids.end(), id);
            if (it == ids.end()) throw std::runtime_error("unknown gameplay cue");
            const auto n = size_t(it - ids.begin());
            for (size_t b = 0; b < 2; ++b) {
                const std::string bank = b ? "B" : "A";
                const auto &entry = item.at("bancos").at(bank);
                const std::string name = entry.at("archivo");
                const auto &frames = entry.at("frames");
                if (index_[b][n].frames || name != "audio/" + bank + "/" + id + ".wav" ||
                    !frames.is_number_unsigned() || !frames.get<uint64_t>() ||
                    frames.get<uint64_t>() > uint64_t(Cue(n) == Cue::victory ? 36 : 9) * 48000)
                    throw std::runtime_error("invalid gameplay clip: " + id);
                index_[b][n] = {directory / name, frames.get<uint32_t>()};
            }
        }
        for (size_t i = 1; i < count; ++i)
            if (!index_[0][i].frames) throw std::runtime_error("incomplete cue manifest");
        thread_ = std::thread([this] { run(); });
    }
    ~Library() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            stop_ = true;
        }
        cv_.notify_one();
        thread_.join();
    }
    void preload(char bank, bool final) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (bank != pack_) {
            pack_ = bank;
            sounds_ = {};
            loaded_ = {};
            final_ = false;
        } else if (!final || final_) return;
        final_ = final;
        pending_ = true;
        cv_.notify_one();
    }
    // nullopt = loading. Engaged null = failed, no retries on each frame.
    std::optional<Sound> find(char bank, Cue c) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (bank != pack_ || !loaded_[size_t(c)]) return std::nullopt;
        return sounds_[size_t(c)];
    }
};
} // namespace gameplay_cues
