#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <limits>
#include <vector>
#include <type_traits>
#include <utility>
namespace wild {
struct BedPixels {
    unsigned width = 0, height = 0;
    float low = 0, span = 0;
    std::vector<uint8_t> pixels;
};
inline void wetlandBed(float mask, float &height, float &shore) {
    height = 3.34f - 3.f * std::max(0.f, mask - .61f);
    shore = std::abs(mask - .61f) * 52.f;
}
template <class Heights> inline float tileHeight(const Heights &h, double x, double z) {
    const int ix = std::clamp(int(std::floor(x)), 0, 47), iz = std::clamp(int(std::floor(z)), 0, 47);
    const double fx = x - ix, fz = z - iz;
    const int a = iz * 49 + ix, b = a + 1, d = a + 49, c = d + 1;
    return float(fx + fz <= 1 ? h[a] + fx * (h[b] - h[a]) + fz * (h[d] - h[a])
                              : h[b] * (1 - fz) + h[d] * (1 - fx) + h[c] * (fx + fz - 1));
}
template <class Bed, class Chunks, class Sample>
bool prepareBed(Bed &bed, const Chunks &chunks, int minCX, int minCZ, unsigned spanX, unsigned spanZ,
                Sample sample) {
    try {
        constexpr int side = 48;
        constexpr unsigned maxSpan = 64;
        if (!spanX || !spanZ || spanX > maxSpan || spanZ > maxSpan)
            return false;
        const int64_t maxCX = int64_t(minCX) + spanX - 1, maxCZ = int64_t(minCZ) + spanZ - 1;
        if (std::abs(int64_t(minCX)) > 1000000 || std::abs(int64_t(minCZ)) > 1000000 || maxCX > 1000000 ||
            maxCZ > 1000000)
            return false;
        std::vector<uint8_t> seen(size_t(spanX) * spanZ, 0);
        bool wet = false;
        float low = 0, high = 4;
        for (const auto &chunk : chunks) {
            int64_t dx = int64_t(chunk.cx) - minCX, dz = int64_t(chunk.cz) - minCZ;
            if (dx < 0 || dz < 0 || dx >= spanX || dz >= spanZ || chunk.heights.size() != 49u * 49u)
                return false;
            auto idx = size_t(dz) * spanX + size_t(dx);
            if (seen[idx]++)
                return false;
            for (float h : chunk.heights) {
                if (!std::isfinite(h))
                    return false;
                low = std::min(low, h);
                high = std::max(high, h);
            }
            wet |= !chunk.water.empty();
        }
        if (!wet)
            return true;
        const unsigned width = spanX * side * 2 + 1, height = spanZ * side * 2 + 1;
        std::vector<uint8_t> pixels(size_t(width) * height * 4, 0);
        const float extentX = float(spanX * side), extentZ = float(spanZ * side);
        const float minX = float(int64_t(minCX) * side - 24), minZ = float(int64_t(minCZ) * side - 24);
        const float maxX = std::nextafter(minX + extentX, minX), maxZ = std::nextafter(minZ + extentZ, minZ),
                    range = high - low;
        for (const auto &chunk : chunks) {
            if (chunk.water.empty())
                continue;
            unsigned left = unsigned(int64_t(chunk.cx) - minCX) * side * 2,
                     top = unsigned(int64_t(chunk.cz) - minCZ) * side * 2;
            for (unsigned j = top; j <= top + side * 2; ++j) {
                const float z = std::min(minZ + j * .5f, maxZ);
                for (unsigned i = left; i <= left + side * 2; ++i) {
                    const float x = std::min(minX + i * .5f, maxX);
                    float h = 0, shore = 0;
                    if constexpr(std::is_invocable_v<Sample,decltype(chunk),unsigned,unsigned,float&,float&>)
                        sample(chunk,i-left,j-top,h,shore);
                    else
                        sample(x,z,h,shore);
                    if (!std::isfinite(h) || !std::isfinite(shore))
                        return false;
                    auto value = std::lround(65535.f * std::clamp((h - low) / range, 0.f, 1.f));
                    size_t p = (size_t(j) * width + i) * 4;
                    pixels[p] = uint8_t(value >> 8);
                    pixels[p + 1] = uint8_t(value);
                    pixels[p + 2] = uint8_t(std::lround(255.f * std::clamp(shore / 4.f, 0.f, 1.f)));
                    pixels[p + 3] = 255;
                }
            }
        }
        bed.width = width;
        bed.height = height;
        bed.low = low;
        bed.span = range;
        bed.pixels = std::move(pixels);
        return true;
    } catch (...) {
        return false;
    }
}
} // namespace wild
