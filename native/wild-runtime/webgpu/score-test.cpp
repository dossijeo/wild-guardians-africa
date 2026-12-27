// Run with the index produced by convert-gameplay-music.cjs.
#include "score.h"
#include <fstream>
#include <iostream>

using Json = nlohmann::json;

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    std::ifstream input(argv[1], std::ios::binary);
    const std::string source((std::istreambuf_iterator<char>(input)), {});
    auto index = Json::parse(source);
    wild::webgpu::Score score;
    for (unsigned bank : {0u, 1u}) {
        const auto &pack = index.at("packs").at(bank ? "b" : "a");
        const auto duration = pack.at("tracks").at(0).at("frames").get<uint64_t>();
        uint64_t cursor = 0, fade = 0, next = 0, slices = 0, bytes = 0;
        unsigned wraps = 0;
        while (wraps < 2 && slices++ < 512) {
            const auto *text = score.slice(reinterpret_cast<const uint8_t *>(source.data()),
                                           !cursor && !bank ? source.size() : 0, bank, cursor);
            if (!text) return 2;
            auto packet = Json::parse(text);
            const auto count = packet.at("frames").get<uint64_t>();
            const auto &decks = packet.at("decks");
            if (!count || count > 7 * 48000 || decks.empty() || decks.size() > 2) return 3;
            uint64_t held = 0;
            for (size_t d = 0; d < decks.size(); ++d) {
                const auto &rows = decks[d].at("rows");
                if (rows.size() != 8) return 4;
                for (const auto &row : rows) {
                    const auto &track = pack.at("tracks").at(row.at("id").get<size_t>());
                    const auto &w = track.at("windows").at(decks[d].at("window").get<size_t>());
                    const auto origin = row.at("firstSample").get<uint64_t>() + row.at("offset").get<uint64_t>();
                    if (origin != (d ? fade : next) || origin < w.at("startSample").get<uint64_t>() ||
                        origin + count > w.at("endSample").get<uint64_t>() ||
                        row.at("startByte") != w.at("startByte") || row.at("endByte") != w.at("endByte"))
                        return 5;
                    held += row.at("decodedSamples").get<uint64_t>() * 2 * sizeof(float);
                }
            }
            bytes = std::max(bytes, held);
            if (decks.size() == 2) fade += count;
            cursor += count;
            next += count;
            if (next == duration) {
                if (!fade || fade != packet.at("fade").get<uint64_t>()) return 6;
                next = fade;
                fade = 0;
                ++wraps;
            }
        }
        if (wraps != 2) return 7;
        std::cout << "Bank " << bank << ", slices " << slices << ", wraps " << wraps
                  << ", largest slice PCM at 48 kHz " << bytes << " bytes\n";
    }
}
