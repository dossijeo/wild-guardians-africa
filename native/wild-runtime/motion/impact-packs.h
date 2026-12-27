#pragma once
#include "../resources/layout.h"
#include <filesystem>
#include <system_error>
#include <string>

namespace wild::motion {
// This is an availability probe only; parsers still validate every pack later.
inline bool impactPacksAvailable(const std::filesystem::path &directory) noexcept {
    try {
        constexpr const char *names[] = {"warthog", "lion", "rhino", "hyena", "buffalo"};
        auto available = [](const std::filesystem::path &file) {
            return wild::resource::available(file);
        };
        for (const char *name : names) {
            const std::string species(name);
            if (!available(directory / (species + ".wgc1")) ||
                !available(directory / (species + ".recovery.wgs1")))
                return false;
        }
        return available(directory / "recovery.bin") && available(directory / "recovery.json");
    } catch (...) {
        return false;
    }
}
} // namespace wild::motion
