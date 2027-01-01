#pragma once
#include <algorithm>
#include <cstdint>

namespace wild::render {
// Stable values in native and browser profiles. Only scale the world, never
// the display-space camera, interface, pointer coordinates or save previews.
enum Resolution { Native, Wsr, Linear75, Linear50 };
struct WorldSize { unsigned w, h; };
inline constexpr WorldSize worldSize(unsigned w, unsigned h, int mode) {
    auto scale = [mode](unsigned x) {
        const auto n = std::uint64_t(x);
        return unsigned(mode == Wsr ? n * 4 / 5 : mode == Linear75 ? n * 3 / 4 :
                        mode == Linear50 ? n / 2 : n);
    };
    return w < 5 || h < 5 ? WorldSize{w,h} : WorldSize{scale(w),scale(h)};
}
inline const char *resolutionName(int mode, bool english) {
    switch (mode) {
    case Wsr: return "WSR (80 %)";
    case Linear75: return english ? "Bilinear (75 %)" : "Bilineal (75 %)";
    case Linear50: return english ? "Bilinear (50 %)" : "Bilineal (50 %)";
    default: return english ? "Native" : "Nativa";
    }
}
} // namespace wild::render
