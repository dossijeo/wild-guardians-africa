#pragma once
#include "acting-beat.h"
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <map>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>
#include <json.hpp>

struct GuardianGestureEvent {
    std::string clip;
    double start = 0, end = 0;
    wild::acting::Phrase phrase = wild::acting::Phrase::Original;
};
struct GuardianGestureVoice {
    std::string language;
    double duration = 0;
    std::vector<GuardianGestureEvent> gestures;
};
struct GuardianGestureSample {
    std::string clip = "Idle", mantle = "Mantle_Breeze";
    double idleTime = 0, floatTime = 0, mantleTime = 0, gestureTime = 0;
    float idleWeight = 1, floatWeight = 1, mantleWeight = 1, gestureWeight = 0;
    bool requiresUnbakedGesture = false;
    wild::acting::Phrase phrase = wild::acting::Phrase::Original;
    unsigned explanation = 0; // Zero-based within the current line.
    float accentDelay = 0; // Portrait offset in normalized clip time.
};

class GuardianGestureBank {
    std::map<std::string, double> clips_;
    std::map<std::string, GuardianGestureVoice> voices_;

  public:
    static GuardianGestureBank load(const std::filesystem::path &file) {
        if (std::filesystem::file_size(file) > 1024 * 1024)
            throw std::runtime_error("Guardian gesture index too large");
        std::ifstream in(file, std::ios::binary);
        if (!in)
            throw std::runtime_error("Guardian gesture index unavailable");
        return fromJson(nlohmann::json::parse(in));
    }
    static GuardianGestureBank loadMemory(const std::uint8_t *data, std::size_t n) {
        if (!data || !n || n > 1024u*1024u)
            throw std::runtime_error("Invalid Guardian gesture buffer");
        return fromJson(nlohmann::json::parse(data, data+n));
    }
    static GuardianGestureBank fromJson(const nlohmann::json &j) {
        if (j.at("version") != 1)
            throw std::runtime_error("Invalid Guardian gesture index");
        GuardianGestureBank bank;
        for (auto it = j.at("clips").begin(); it != j.at("clips").end(); ++it) {
            double v = it.value().get<double>();
            if (!std::isfinite(v) || v <= 0)
                throw std::runtime_error("Invalid Guardian clip duration");
            bank.clips_.emplace(it.key(), v);
        }
        for (const char *name : {"Idle", "Float", "Mantle_Breeze", "Explain", "Warning", "Enthusiasm"})
            if (!bank.clips_.count(name))
                throw std::runtime_error("Missing Guardian clip");
        for (const auto &r : j.at("records")) {
            const std::string id = r.at("id");
            GuardianGestureVoice voice;
            voice.language = r.at("language");
            voice.duration = r.at("duration");
            if (id.empty() || (voice.language != "es" && voice.language != "en") ||
                !std::isfinite(voice.duration) || voice.duration <= 0)
                throw std::runtime_error("Invalid Guardian voice");
            for (const auto &e : r.at("gestures")) {
                GuardianGestureEvent item{e.at("clip"), e.at("start"), e.at("end")};
                if (!bank.clips_.count(item.clip) || !std::isfinite(item.start) || !std::isfinite(item.end) ||
                    item.start < 0 || item.end <= item.start || item.end > voice.duration)
                    throw std::runtime_error("Invalid Guardian gesture");
                voice.gestures.push_back(std::move(item));
            }
            // Use visible duration after overlap, never language-specific IDs.
            using wild::acting::Phrase;
            double covered = 0, longest = 0;
            GuardianGestureEvent *main = nullptr;
            for (auto &cue : voice.gestures) {
                const double visible = cue.end - std::max(covered, cue.start);
                covered = std::max(covered, cue.end);
                if (cue.clip == "Explain" && visible > longest + 1e-6) {
                    longest = visible;
                    main = &cue;
                }
            }
            unsigned secondary = 0;
            Phrase previous = Phrase::Original;
            for (auto &cue : voice.gestures) {
                // Answer the first accent instead of replaying it at full size.
                if (cue.clip == "Warning")
                    cue.phrase = previous == Phrase::Warn ? Phrase::Caution : Phrase::Warn;
                if (cue.clip == "Enthusiasm")
                    cue.phrase = previous == Phrase::Celebrate ? Phrase::Encourage : Phrase::Celebrate;
                previous = cue.phrase;
                if (cue.clip != "Explain") continue;
                if (&cue == main) cue.phrase = Phrase::Main;
                else if (&cue == &voice.gestures.front()) cue.phrase = Phrase::Present;
                else cue.phrase = secondary++ % 2 ? Phrase::Listen : Phrase::Detail;
            }
            if (!bank.voices_.emplace(id, std::move(voice)).second)
                throw std::runtime_error("Duplicate Guardian voice");
        }
        return bank;
    }
    std::size_t voices() const { return voices_.size(); }
    std::optional<GuardianGestureSample> sample(const std::string &id, const std::string &language,
                                                double visualTime, double voiceTime, bool playing,
                                                bool reduced) const {
        const auto found = voices_.find(id);
        if (found == voices_.end() || found->second.language != language || !std::isfinite(visualTime) ||
            visualTime < 0 || !std::isfinite(voiceTime) || voiceTime < 0)
            return std::nullopt;
        GuardianGestureSample s;
        s.idleTime = std::fmod(visualTime, clips_.at("Idle"));
        s.floatTime = std::fmod(visualTime, clips_.at("Float"));
        s.mantleTime = std::fmod(visualTime, clips_.at("Mantle_Breeze"));
        if (reduced) {
            s.idleWeight = s.floatWeight = s.mantleWeight = 0;
            return s;
        }
        double available = 0;
        unsigned explanations = 0;
        if (playing)
            for (const auto &event : found->second.gestures) {
                if (voiceTime >= event.end)
                    available = std::max(available,event.end);
                if (voiceTime >= event.start && voiceTime < event.end) {
                    // Preserve authored phase and first-event priority. A cue
                    // hidden behind its predecessor only fades in once visible.
                    const double onset = std::max(available,event.start);
                    s.clip = event.clip;
                    s.phrase = event.phrase;
                    if (s.clip=="Explain") s.explanation=explanations;
                    constexpr double rise = .35, fall = .45, full = rise + fall;
                    const double span = event.end - onset;
                    // Recover the lift before the feather and palm follow-through.
                    // Keep the original track clock and let the existing fade
                    // absorb the tail. Very short fragments have no room.
                    if (onset > event.start && span >= full && event.clip == "Enthusiasm")
                        s.accentDelay = float(std::min(.22, .60*(onset-event.start)/(event.end-event.start)));
                    double strength = std::min({1.0, (voiceTime - onset) / rise, (event.end - voiceTime) / fall});
                    if (span < full) {
                        // A truncated cue reverses mid-fade. Average the two
                        // slopes around the crossing, leaving both ends intact.
                        const double radius = std::min(.15 * span, full - span);
                        const double inside = radius - std::abs((voiceTime - onset) - span * rise / full);
                        if (inside > 0)
                            strength -= (1 / rise + 1 / fall) * inside * inside / (4 * radius);
                    }
                    s.gestureWeight = float(strength);
                    s.idleWeight = 1 - s.gestureWeight;
                    s.gestureTime = std::min(clips_.at(event.clip), (voiceTime - event.start) /
                                                                        (event.end - event.start) *
                                                                        clips_.at(event.clip));
                    s.requiresUnbakedGesture = true;
                    break;
                }
                if (event.clip=="Explain") ++explanations;
            }
        return s;
    }
};
