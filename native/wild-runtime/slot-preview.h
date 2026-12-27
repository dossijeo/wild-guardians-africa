#pragma once
#include <algorithm>
#include <cstdint>

namespace wild::preview {
inline constexpr uint32_t width = 256, height = 144, count = 4;
struct Crop { uint32_t x, y, w, h; };
inline Crop crop(uint32_t w, uint32_t h) {
    if (!w || !h) return {};
    const auto cw = std::max(1u, std::min(w, h * width / height));
    const auto ch = std::max(1u, std::min(h, w * height / width));
    return {(w - cw) / 2, (h - ch) / 2, cw, ch};
}
} // namespace wild::preview
