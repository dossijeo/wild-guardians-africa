#pragma once
#include "../resources/layout.h"
#include <charconv>
#include <stdexcept>
#include <string_view>

namespace wild::engine {
struct Launch {
    std::shared_ptr<resource::Mount> mount = std::make_shared<resource::Mount>();
    int biome = 0, culture = 0;
    int frames = 0;
    bool automated = false, sessionTrace = false, testRgba = false;
    std::filesystem::path capture;

    static int64_t number(std::string_view text, int64_t limit) {
        int64_t value = 0;
        const auto end = text.data() + text.size();
        const auto result = std::from_chars(text.data(), end, value);
        if (result.ec != std::errc{} || result.ptr != end || value < 0 || value > limit)
            throw std::runtime_error("Invalid scene argument");
        return value;
    }

    // SDLActivity passes plain argv on its SDL thread. Every asset carries
    // both bounds, even if the underlying file currently contains one asset.
    Launch(int argc, char **argv) {
        namespace fs = std::filesystem;
        for (int i = 1; i < argc; ++i) {
            const std::string_view arg = argv[i];
            if (arg == "--asset" && argc - i >= 5) {
                auto name = fs::u8path(argv[i + 1]);
                auto file = fs::u8path(argv[i + 2]);
                const auto offset = number(argv[i + 3], INT64_MAX);
                const auto length = number(argv[i + 4], INT64_MAX);
                if (!mount->add(name, file, {offset, length})) throw std::runtime_error("Invalid asset location");
                i += 4;
            } else if (arg == "--scene" && argc - i >= 3) {
                biome = int(number(argv[++i], 5));
                culture = int(number(argv[++i], 4));
#ifdef __ANDROID__
            } else if (arg == "--session-trace") {
                sessionTrace = true;
            } else if (arg == "--test-rgba" && sessionTrace) {
                testRgba = true;
#else
            } else if (arg == "--frames" && i + 1 < argc) {
                frames = int(number(argv[++i], 100000));
                automated = frames != 0;
            } else if (arg == "--capture" && i + 1 < argc) {
                capture = fs::u8path(argv[++i]);
#endif
            } else throw std::runtime_error("Invalid launcher arguments");
        }
        if (mount->find("wild-mounted/wild-ui.wgu").path.empty())
            throw std::runtime_error("Missing native scene resources");
    }
};
} // namespace wild::engine
