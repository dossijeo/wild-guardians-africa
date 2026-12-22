#ifndef NOMINMAX
#define NOMINMAX
#endif
#include "mf-window.h"
#include <json.hpp>
#include <iostream>
#include <cstdio>
#include <fcntl.h>
#include <io.h>

namespace {
struct MediaRuntime {
    MediaRuntime() {
        music_window::check(CoInitializeEx(nullptr, COINIT_MULTITHREADED), "COM init");
        const auto hr = MFStartup(MF_VERSION, MFSTARTUP_FULL);
        if (FAILED(hr))
            CoUninitialize();
        music_window::check(hr, "MF startup");
    }
    ~MediaRuntime() {
        MFShutdown();
        CoUninitialize();
    }
};

void compareTrack(const char *pack, int i) {
    using namespace music_window;
    const auto index = nlohmann::json::parse(std::ifstream("index.json"));
    const auto &track = index.at("packs").at(pack).at("tracks").at(i);
    const auto file = std::filesystem::u8path(track.at("file").get<std::string>());
    uint64_t next = 0;
    int peak = 0;
    const auto &windows = track.at("windows");
    for (const auto &w : windows) {
        Range range{w.at("startByte"), w.at("endByte"), w.at("firstSample"), w.at("startSample"),
                    w.at("endSample")};
        if (range.startSample != next)
            throw std::runtime_error("gap or overlap");
        auto pcm = decode(file, range);
        if (pcm.size() != 2 * (range.endSample - next))
            throw std::runtime_error("decoded length");
        std::vector<int16_t> ref(pcm.size());
        if (!std::cin.read(reinterpret_cast<char *>(ref.data()), ref.size() * sizeof(int16_t)))
            throw std::runtime_error("short continuous reference");
        for (size_t j = 0; j < pcm.size(); ++j) {
            const int error = std::abs(int(pcm[j]) - int(ref[j]));
            if (error > 1)
                throw std::runtime_error("PCM mismatch at frame " + std::to_string(next + j / 2) + " error " +
                                         std::to_string(error));
            peak = std::max(peak, error);
        }
        next = range.endSample;
    }
    if (next != track.at("frames").get<uint64_t>() || std::cin.peek() != EOF)
        throw std::runtime_error("track length mismatch");
    std::cout << file.string() << " windows=" << windows.size() << " frames=" << next << " peak=" << peak
              << '\n';
}
} // namespace
int main(int argc, char **argv) {
    try {
        if (argc != 3 || _setmode(_fileno(stdin), _O_BINARY) == -1)
            throw std::runtime_error("expected pack, track and PCM stdin");
        MediaRuntime mf;
        compareTrack(argv[1], std::stoi(argv[2]));
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
