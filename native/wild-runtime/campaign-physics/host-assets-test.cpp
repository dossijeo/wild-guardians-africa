#include "host-assets.h"
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <vector>
namespace fs = std::filesystem;
void check(bool v, const char *s) {
    if (!v)
        throw std::runtime_error(s);
}
template <class F> void reject(F f) {
    bool failed = false;
    try {
        f();
    } catch (...) {
        failed = true;
    }
    check(failed, "expected rejection");
}
int main(int argc, char **argv) {
    const auto temp = fs::temp_directory_path() /
                      fs::u8path("wild-assets-ñ-" +
                                 std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()));
    try {
        fs::create_directories(temp / "root" / "content");
        fs::create_directories(temp / "outside");
        {
            std::ofstream f(temp / "root" / "wild-rules.js", std::ios::binary);
            f << "hello";
        }
        wild::campaign::HostAssets assets(temp / "root");
        auto v = assets.read("wild-rules.js");
        check(std::string(v.begin(), v.end()) == "hello", "content");
        for (const char *bad : {"../wild-rules.js", "./wild-rules.js", "wild-rules.js/..", "WILD-RULES.JS",
                                "content\\destruction.json", "/wild-rules.js", "motion-packs/lion.wgm2/../x"})
            reject([&] { assets.read(bad); });
        reject([&] { assets.read("wild-embedded.js"); });
        {
            std::ofstream f(temp / "outside" / "destruction.json");
            f << "outside";
        }
        std::error_code ec;
        fs::create_symlink(temp / "outside" / "destruction.json",
                           temp / "root" / "content" / "destruction.json", ec);
        if (!ec)
            reject([&] { assets.read("content/destruction.json"); });
        else
            std::cout << "symlink test skipped: " << ec.message() << '\n';
        if (argc > 1) {
            wild::campaign::HostAssets real(fs::u8path(argv[1]));
            for (const char *name :
                 {"wild-rules.js", "wild-campaign-physics.js", "wild-campaign-physics.wasm",
                  "spatial-savanna.wasm", "content/destruction.json", "content/worker-center-templates.json",
                  "motion-packs/recovery.bin", "motion-packs/recovery.json"})
                check(!real.read(name).empty(), "empty real asset");
            for (const char *species : {"warthog", "hyena", "lion", "rhino", "buffalo"})
                for (const char *suffix : {"wgm2", "wgs1", "wgc1", "recovery.wgs1"})
                    check(!real.read(std::string("motion-packs/") + species + "." + suffix).empty(),
                          "empty pack");
        }
        fs::remove_all(temp);
        std::cout << "host assets PASS\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        std::error_code ec;
        fs::remove_all(temp, ec);
        return 1;
    }
}
