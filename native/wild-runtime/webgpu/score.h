#pragma once
#include "../gameplay-loop-schedule.h"
#include "../gameplay-music-wrap.h"
#include <json.hpp>
#include <array>
#include <string>

namespace wild::webgpu {
// The same 48 kHz timeline as the SDL player. No PCM crosses the WASM
// boundary. Only the next group of synchronized byte ranges is published.
class Score {
    using Json = nlohmann::json;
    struct Track {
        unsigned id;
        size_t bytes;
        std::array<double, 3> levels;
        struct Window { uint64_t first, decoded, begin, end; };
        std::vector<Window> windows;
    };
    struct Bank {
        std::vector<gameplay_loop::Range> layout;
        std::vector<Track> tracks;
        uint64_t fade = 0;
    };
    std::array<Bank, 2> banks;
    std::string command;

    static Bank read(const Json &pack, double master) {
        Bank bank;
        const auto &tracks = pack.at("tracks"), &levels = pack.at("policy").at("levels");
        const auto &src = pack.at("source");
        const auto &sections = src.at("navigation").at("sections");
        if (tracks.size() != 10 || sections.empty()) throw std::invalid_argument("score layout");
        const double scale = master * src.at("safetyGain").get<double>();
        if (!(scale > 0 && scale <= 1)) throw std::invalid_argument("score gain");
        std::vector<gameplay_wrap::Range> ranges;
        for (const auto &w : tracks.at(0).at("windows")) {
            ranges.push_back({w.at("startSample"), w.at("endSample")});
            bank.layout.push_back({ranges.back().start, ranges.back().end});
        }
        bank.fade = gameplay_wrap::plan(ranges, sections.back().at("start"), sections.back().at("end")).fadeFrames;
        for (unsigned i = 0; i < tracks.size(); ++i) {
            const auto &t = tracks.at(i), &windows = t.at("windows");
            if (t.at("id") != "s" + std::to_string(i) || windows.size() != ranges.size())
                throw std::invalid_argument("score stem");
            Track stem{i, t.at("bytes"), {levels.at("day").at(i), levels.at("night").at(i),
                                          levels.at("attack").at(i)}, {}};
            for (double &v : stem.levels) {
                if (!(v >= 0 && v <= 1)) throw std::invalid_argument("score level");
                v *= scale;
            }
            if (*std::max_element(stem.levels.begin(), stem.levels.end()) == 0) continue;
            for (const auto &w : windows) {
                const auto &range = ranges[stem.windows.size()];
                Track::Window entry{w.at("firstSample"), w.at("decodedSamples"), w.at("startByte"), w.at("endByte")};
                if (w.at("startSample") != range.start || w.at("endSample") != range.end ||
                    entry.first > range.start || entry.decoded > 8 * 48000 || entry.decoded < range.end - entry.first ||
                    entry.begin >= entry.end || entry.end > stem.bytes)
                    throw std::invalid_argument("score range");
                stem.windows.push_back(entry);
            }
            bank.tracks.push_back(std::move(stem));
        }
        if (bank.tracks.empty()) throw std::invalid_argument("silent score");
        return bank;
    }

  public:
    const char *slice(const uint8_t *data, size_t size, unsigned pack, uint64_t cursor) {
        if (size) {
            auto index = Json::parse(data, data + size);
            if (index.at("codec") != "opus-wrs" || index.at("version") != 1) return nullptr;
            const auto &packs = index.at("packs");
            banks = {read(packs.at("a"), index.at("masterScale")), read(packs.at("b"), index.at("masterScale"))};
        }
        const auto &bank = banks.at(pack);
        auto part = gameplay_loop::locate(bank.layout, bank.fade, cursor);
        if (!part) return nullptr;
        uint64_t frames = part->end - part->start;
        Json decks = Json::array();
        // Split a splice wherever either the incoming or outgoing window ends.
        for (unsigned head = 0; head <= unsigned(part->wrap); ++head) {
            const auto position = (head ? 0 : part->source.start) + part->offset;
            auto it = std::find_if(bank.layout.begin(), bank.layout.end(),
                                   [position](auto r) { return r.end > position; });
            if (it == bank.layout.end()) return nullptr;
            frames = std::min(frames, it->end - position);
            const size_t n = size_t(it - bank.layout.begin());
            Json rows = Json::array();
            for (const auto &track : bank.tracks) {
                const auto &w = track.windows.at(n);
                rows.push_back({{"id", track.id}, {"levels", track.levels}, {"bytes", track.bytes},
                                {"startByte", w.begin}, {"endByte", w.end}, {"firstSample", w.first},
                                {"decodedSamples", w.decoded}, {"offset", position - w.first}});
            }
            decks.push_back({{"window", n}, {"rows", std::move(rows)}});
        }
        command = Json{{"frames", frames}, {"decks", std::move(decks)},
                       {"fade", part->wrap ? bank.fade : 0}, {"offset", part->offset}}.dump();
        return command.c_str();
    }
};
} // namespace wild::webgpu
