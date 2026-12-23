#pragma once
#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::animation {
inline void checkExitImages(const std::string &species, const std::vector<uint8_t> &bare,
                            const std::vector<uint8_t> &recovered,
                            const std::array<std::vector<uint8_t>, 4> &images,
                            const std::vector<uint8_t> &repeatHalf) {
    constexpr int width = 640, height = 360;
    constexpr std::size_t bytes = std::size_t(width) * height * 4;
    if (species.empty() || bare.size() != bytes || recovered.size() != bytes || repeatHalf.size() != bytes)
        throw std::runtime_error("Invalid exit image dimensions");
    struct Measure {
        std::size_t pixels = 0;
        int left = width, top = height, right = -1, bottom = -1;
    };
    auto diff = [&](const std::vector<uint8_t> &a, const std::vector<uint8_t> &b) {
        if (a.size() != bytes || b.size() != bytes)
            throw std::runtime_error("Invalid exit image dimensions");
        Measure m;
        for (std::size_t i = 0; i < bytes; i += 4) {
            int d = 0;
            for (int c = 0; c < 3; ++c)
                d = std::max(d, std::abs(int(a[i + c]) - int(b[i + c])));
            if (d < 4)
                continue;
            const int pixel = static_cast<int>(i / 4), x = pixel % width, y = pixel / width;
            ++m.pixels;
            m.left = std::min(m.left, x);
            m.right = std::max(m.right, x);
            m.top = std::min(m.top, y);
            m.bottom = std::max(m.bottom, y);
        }
        return m;
    };
    if (recovered != images[0] || images[2] != images[3] || images[1] != repeatHalf)
        throw std::runtime_error("Exit endpoint or repeat is not byte-identical");
    const char *names[] = {"enter", "half", "end", "ordinary"};
    std::array<Measure, 4> visible{};
    for (std::size_t i = 0; i < images.size(); ++i) {
        visible[i] = diff(bare, images[i]);
        const auto &m = visible[i];
        if (m.pixels < 100)
            throw std::runtime_error("Exit actor not sufficiently visible");
        if (m.left == 0 || m.right == width - 1 || m.top == 0 || m.bottom == height - 1)
            throw std::runtime_error("Exit foreground reaches image boundary");
    }
    const auto first = diff(images[0], images[1]), second = diff(images[1], images[2]);
    if (!first.pixels || !second.pixels)
        throw std::runtime_error("Exit phases have no visible movement");
    std::cout << "EXIT_IMAGES " << species;
    for (std::size_t i = 0; i < visible.size(); ++i) {
        const auto &m = visible[i];
        std::cout << ' ' << names[i] << '=' << m.pixels << '@' << m.left << ',' << m.top << '-' << m.right
                  << ',' << m.bottom;
    }
    std::cout << " movement=" << first.pixels << ',' << second.pixels << " repeat=identical\n";
}
} // namespace wild::animation
