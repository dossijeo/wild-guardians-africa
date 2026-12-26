#pragma once
#include "gameplay-music-events.h"
#include "gameplay-loop-schedule.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <optional>
#include <set>
#include <utility>

namespace gameplay_cues {
enum class Cue {
    none, founded, dusk, breeze, raid, wave, threat, destroyed, retreat, calm, victorious, wounded,
    special, ready, awakening, brief, bonus, loss, memory, vigil, victory, defeat, postgame, count
};
inline constexpr std::array<const char *, size_t(Cue::count)> ids = {
    "", "WG_01_fundacion", "WG_02_ocaso", "WG_02_brisa", "WG_03_incursores",
    "WG_04_oleada", "WG_06_amenaza", "WG_06_perdida", "WG_07_retirada",
    "WG_08_tranquilo", "WG_08_victorioso", "WG_08_herido", "WG_08_especial",
    "WG_09_disponible", "WG_10_despertar", "WG_10_breve", "WG_11_bonanza",
    "WG_11_perdida", "WG_12_memoria", "WG_13_vigilia", "WG_14_victoria",
    "WG_15_derrota", "WG_16_continuar"
};
inline bool dawn(Cue c) { return c >= Cue::calm && c <= Cue::special; }
inline bool result(Cue c) { return c == Cue::victory || c == Cue::defeat; }
inline bool danger(Cue c) { return c >= Cue::raid && c <= Cue::destroyed; }
inline bool warning(Cue c) {
    return danger(c) || c == Cue::ready || c == Cue::retreat || c == Cue::bonus || c == Cue::loss;
}
inline float gain(Cue c) {
    if (result(c)) return 1.f;
    return c == Cue::raid || c == Cue::wave ? .56234133f : .70794578f;
}
inline float duck(Cue c) {
    if (c == Cue::none) return 1.f;
    if (c == Cue::vigil || result(c)) return 0.f;
    return warning(c) ? .70794578f : .50118723f;
}
inline int priority(Cue c) {
    if (result(c)) return 100;
    if (c == Cue::postgame) return 95;
    if (c == Cue::memory) return 90;
    if (c == Cue::vigil) return 80;
    if (c == Cue::awakening || c == Cue::brief) return 70;
    if (c == Cue::raid) return 65;
    if (c == Cue::destroyed) return 64;
    if (c == Cue::threat) return 63;
    if (c == Cue::wave) return 62;
    if (c == Cue::retreat) return 60;
    if (dawn(c)) return 50;
    if (c == Cue::founded) return 40;
    if (c == Cue::dusk || c == Cue::breeze) return 30;
    if (c == Cue::ready) return 20;
    return c == Cue::none ? 0 : 10;
}
inline bool replaces(Cue next, Cue current) {
    if (next == Cue::none) return false;
    if (current == Cue::none) return true;
    if (next == Cue::postgame && result(current)) return true;
    if (result(current)) return false;
    if (danger(next)) return true;
    if (dawn(next) && current == Cue::retreat) return true;
    return priority(next) >= priority(current);
}
inline int bpm(char pack) { return pack == 'b' ? 108 : 110; }
// A crossfade has two possible clocks. Use the dominant deck and reject
// a proposed wait if it crosses a splice or the available buffer.
inline uint32_t beatDelay(char pack, uint64_t cursor, uint64_t buffered,
                          const std::vector<gameplay_loop::Range> &ranges, uint64_t fade) {
    const auto at = gameplay_loop::locate(ranges, fade, cursor);
    if (!at || !buffered) return 0;
    const bool head = at->wrap && at->offset * 2 >= fade;
    const auto pos = (head ? 0 : at->source.start) + at->offset;
    const double origin = pack == 'b' ? 1.211 : 1.437;
    const double phase = (double(pos) / 48000. - origin) * bpm(pack) / 60.;
    const auto delay = uint32_t(std::llround((std::ceil(phase) - phase) * 2880000. / bpm(pack)));
    if (delay > 48000 * 18 / 100 || delay >= buffered) return 0;
    if (at->wrap && !head && 2 * (at->offset + delay) >= fade) return 0;
    if (!at->wrap && pos + delay >= ranges.back().end - fade) return 0;
    return delay;
}

class Selection {
  public:
    Cue choose(const GameplayMusicFrame &f, char pack, bool raid, Cue current, bool audible) {
        if (session_ != f.session) {
            *this = Selection{};
            session_ = f.session;
            floor_ = last_ = f.baseline;
            blessed_ = f.blessed;
        }
        Cue best = Cue::none, alarm = Cue::none;
        auto propose = [&](Cue c) {
            if (priority(c) > priority(best)) best = c;
            if (danger(c) && priority(c) > priority(alarm)) alarm = c;
        };
        bool atDawn = false, ready = false, ended = false, applied = false, night = false;
        // A batch can be unordered. Keep only facts at the high-water mark
        // across frames, plus encounter ids that must not repeat later.
        uint64_t high = last_;
        std::set<std::pair<std::string,std::string>> latest;
        for (const auto &e : f.events) {
            if (e.sequence <= floor_ || e.sequence < last_) continue;
            const auto key = std::make_pair(e.type, e.id);
            if (e.sequence == last_ && seen_.count(key)) continue;
            if (e.sequence > high) {
                high = e.sequence;
                latest.clear();
            }
            if (e.sequence == high && !latest.insert(key).second) continue;
            if (!e.id.empty() && (e.type == "RaidSpawned" || e.type == "RaidWaveSpawned" ||
                                  e.type == "VillageFounded") && !unique_.insert(key).second)
                continue;
            if (e.type == "VillageFounded") propose(Cue::founded);
            else if (e.type == "NightStarted") night = true;
            else if (e.type == "RaidSpawned") propose(Cue::raid);
            else if (e.type == "RaidWaveSpawned") {
                if (!waveAt_ || (f.nowMs >= *waveAt_ && (f.nowMs - *waveAt_) >=
                                  uint64_t(std::ceil(480000. / bpm(pack))))) propose(Cue::wave);
            } else if (e.type == "BlessingThreatened") propose(Cue::threat);
            else if (e.type == "BlessingDestroyed") propose(Cue::destroyed);
            else if (e.type == "RaidEnded") ended = true;
            else if (e.type == "Dawn") {
                atDawn = true;
                switch (e.value) {
                case 1: propose(Cue::calm); break;
                case 2: propose(Cue::wounded); break;
                case 3: propose(Cue::victorious); break;
                case 4: propose(Cue::special); break;
                default: propose(special_ ? Cue::special : Cue::calm); break;
                }
            } else if (e.type == "AwakeningReady") ready = true;
            else if (e.type == "BlessingApplied") applied = true;
            else if (e.type == "AgriculturalEventApplied" && e.value)
                propose(e.value > 0 ? Cue::bonus : Cue::loss);
            else if (e.type == "GameOver" && !finished_) propose(Cue::defeat);
            else if (e.type == "CampaignWon" && !finished_) propose(Cue::victory);
            else if (e.type == "PostgameStarted" && !continued_) {
                continued_ = true;
                proposedFinal_ = false;
                propose(Cue::postgame);
            }
        }
        if (high != last_) seen_.clear();
        seen_.insert(latest.begin(), latest.end());
        last_ = high;
        if (night) {
            if (f.completedNights == 99 && !f.postgame) propose(Cue::vigil);
            else if (!raid && alarm == Cue::none) propose(breeze_ ? Cue::breeze : Cue::dusk);
        }
        if (applied) {
            propose(blessed_ ? Cue::brief : Cue::awakening);
            blessed_ = true;
        }
        if (ended && !atDawn && !f.result) propose(Cue::retreat);
        if (atDawn && !f.postgame && f.dueCinematicAct >= 1 && f.dueCinematicAct <= 9)
            propose(Cue::memory);
        if (result(best)) {
            finished_ = true;
            proposedFinal_ = best == Cue::victory && audible && (f.cinematic ||
                             (f.dueCinematicAct == 10 && !f.result));
        }
        if (proposedFinal_ && f.result && !f.cinematic) {
            proposedFinal_ = false;
            best = Cue::victory;
        }
        if (!audible || f.cinematic || proposedFinal_) {
            afterDawn_ = false;
            if (!audible || f.postgame) proposedFinal_ = false;
            return Cue::none;
        }
        if (f.result && !result(best) && best != Cue::postgame) return Cue::none;
        if (alarm != Cue::none && !result(best) && best != Cue::memory) best = alarm;
        if (ready && !atDawn && f.awakeningReady) propose(Cue::ready);
        if (afterDawn_) {
            if (!f.awakeningReady || (!dawn(current) && current != Cue::none))
                afterDawn_ = false;
            else if (current == Cue::none) {
                afterDawn_ = false;
                propose(Cue::ready);
            }
        }
        if (!replaces(best, current)) return Cue::none;
        afterDawn_ = dawn(best) && ready && f.awakeningReady;
        if (dawn(best)) special_ = !special_;
        if (best == Cue::wave) waveAt_ = f.nowMs;
        if (best == Cue::dusk || best == Cue::breeze) breeze_ = !breeze_;
        return best;
    }

  private:
    uint64_t session_ = 0, floor_ = 0, last_ = 0;
    std::set<std::pair<std::string,std::string>> seen_, unique_;
    std::optional<uint64_t> waveAt_;
    bool blessed_ = false, breeze_ = false, special_ = false, afterDawn_ = false;
    bool finished_ = false, proposedFinal_ = false, continued_ = false;
};
} // namespace gameplay_cues
