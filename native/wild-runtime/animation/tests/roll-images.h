#pragma once
#include <algorithm>
#include <array>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::animation {
inline void checkRollImages(const std::string &species, const std::vector<uint8_t> &bare,
                            const std::array<std::vector<uint8_t>, 6> &images,
                            const std::vector<uint8_t> &repeat) {
    constexpr int width = 640, height = 360;
    constexpr std::size_t size = std::size_t(width) * height * 4;
    if (species.empty() || bare.size() != size || repeat.size() != size)
        throw std::runtime_error("Invalid roll image dimensions");
    struct Measure {
        std::size_t pixels = 0;
        int left = width, top = height, right = -1, bottom = -1;
    };
    auto diff = [&](const std::vector<uint8_t> &a, const std::vector<uint8_t> &b) {
        if (a.size() != size || b.size() != size)
            throw std::runtime_error("Invalid roll image size");
        Measure m;
        for (std::size_t i = 0; i < size; i += 4) {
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
    const char *labels[] = {"start", "fallen", "turn", "rise", "mid", "end"};
    std::array<Measure, 6> visible{};
    for (std::size_t i = 0; i < images.size(); ++i) {
        visible[i] = diff(bare, images[i]);
        if (visible[i].left == 0 || visible[i].top == 0 || visible[i].right == width - 1 ||
            visible[i].bottom == height - 1)
            throw std::runtime_error(species + " roll reaches frame edge at " + labels[i]);
        if (visible[i].pixels < 100)
            throw std::runtime_error("Roll phase not visibly distinct from background");
    }
    if (images[2] != repeat)
        throw std::runtime_error("Turn capture not byte-identical on repeat");
    // Rise at age zero may intentionally equal turn. Test meaningful phase changes instead.
    const auto fall = diff(images[0], images[1]), turn = diff(images[1], images[2]),
               recovery = diff(images[3], images[4]), finish = diff(images[4], images[5]);
    if (std::min({fall.pixels, turn.pixels, recovery.pixels, finish.pixels}) < 30)
        throw std::runtime_error("Roll phases visually indistinguishable");
    std::cout << "ROLL_IMAGES " << species;
    for (std::size_t i = 0; i < visible.size(); ++i) {
        const auto &m = visible[i];
        std::cout << ' ' << labels[i] << '=' << m.pixels << '@' << m.left << ',' << m.top << '-' << m.right
                  << ',' << m.bottom;
    }
    std::cout << " transitions=" << fall.pixels << ',' << turn.pixels << ',' << recovery.pixels << ','
              << finish.pixels << " repeat=identical\n";
}
} // namespace wild::animation
