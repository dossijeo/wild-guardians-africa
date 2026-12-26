#include "motion/impact-packs.h"
#include <array>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>
#include <system_error>

namespace fs = std::filesystem;
static void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}
struct Scratch {
    fs::path path;
    ~Scratch() {
        std::error_code ignored;
        if (!path.empty())
            fs::remove_all(path, ignored);
    }
};
int main(int argc, char **argv) {
    try {
        require(argc == 2, "usage: impact-packs-test <real-packs-directory>");
        require(wild::motion::impactPacksAvailable(fs::u8path(argv[1])), "real packs unavailable or empty");
        constexpr std::array<const char *, 12> files = {
            "warthog.wgc1", "warthog.recovery.wgs1", "lion.wgc1",    "lion.recovery.wgs1",
            "rhino.wgc1",   "rhino.recovery.wgs1",   "hyena.wgc1",   "hyena.recovery.wgs1",
            "buffalo.wgc1", "buffalo.recovery.wgs1", "recovery.bin", "recovery.json"};
        Scratch scratch;
        const auto base = fs::temp_directory_path();
        const auto seed = std::chrono::steady_clock::now().time_since_epoch().count();
        for (int attempt = 0; attempt < 100; ++attempt) {
            auto candidate =
                base / ("wg-impact-packs-" + std::to_string(seed) + "-" + std::to_string(attempt));
            std::error_code ec;
            if (fs::create_directory(candidate, ec)) {
                scratch.path = std::move(candidate);
                break;
            }
            if (ec && ec != std::errc::file_exists)
                throw fs::filesystem_error("create scratch", candidate, ec);
        }
        require(!scratch.path.empty(), "could not create unique scratch directory");
        auto make = [&](const char *name, bool withData) {
            std::ofstream out(scratch.path / name, std::ios::binary | std::ios::trunc);
            if (withData)
                out.put('x');
            out.close();
            require(!out.fail(), "could not create fixture");
        };
        for (const auto name : files)
            make(name, true);
        require(wild::motion::impactPacksAvailable(scratch.path), "complete fixture rejected");
        for (const auto name : files) {
            require(fs::remove(scratch.path / name), "could not remove fixture");
            require(!wild::motion::impactPacksAvailable(scratch.path), "missing file accepted");
            make(name, false);
            require(!wild::motion::impactPacksAvailable(scratch.path), "empty file accepted");
            make(name, true);
        }
        require(wild::motion::impactPacksAvailable(scratch.path), "restored fixture rejected");
        std::cout << "OK: real pack presence, 12 missing and empty cases\n";
        return 0;
    } catch (const std::exception &error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
