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
inline void checkGroupImages(const std::vector<std::uint8_t> &bare,
                             const std::array<std::vector<std::uint8_t>, 5> &images,
                             const std::array<std::vector<std::uint8_t>, 3> &omitted,
                             const std::vector<std::uint8_t> &repeat) {
    constexpr std::size_t width = 640, height = 360, bytes = width * height * 4;
    if (bare.size() != bytes)
        throw std::runtime_error("Group bare image is not RGBA8 640x360");
    if (repeat.size() != bytes)
        throw std::runtime_error("Group moving repeat is not RGBA8 640x360");
    const char *labels[] = {"start", "fall", "reimpact", "moving", "end"};
    const char *actors[] = {"warthog", "lion", "hyena"};
    for (std::size_t i = 0; i < images.size(); ++i)
        if (images[i].size() != bytes)
            throw std::runtime_error(std::string("Group phase has invalid RGBA8 size: ") + labels[i]);
    for (std::size_t i = 0; i < omitted.size(); ++i)
        if (omitted[i].size() != bytes)
            throw std::runtime_error(std::string("Group omission has invalid RGBA8 size: ") + actors[i]);
    auto diff = [](const std::vector<std::uint8_t> &a, const std::vector<std::uint8_t> &b) {
        std::size_t count = 0;
        for (std::size_t i = 0; i < bytes; i += 4) {
            int maximum = 0;
            for (int c = 0; c < 3; ++c)
                maximum = std::max(maximum, std::abs(int(a[i + c]) - int(b[i + c])));
            if (maximum >= 4)
                ++count;
        }
        return count;
    };
    std::array<std::size_t, 5> visible{};
    for (std::size_t i = 0; i < images.size(); ++i) {
        visible[i] = diff(bare, images[i]);
        if (visible[i] < 100)
            throw std::runtime_error(std::string("Group not visibly distinct from background: ") + labels[i]);
    }
    if (images[1] != images[2])
        throw std::runtime_error("Group fall and reimpact images differ");
    if (images[3] != repeat)
        throw std::runtime_error("Group moving repeat differs");
    const auto motion = diff(images[1], images[3]);
    if (motion < 30)
        throw std::runtime_error("Group fall and moving frames show insufficient change");
    std::array<std::size_t, 3> contribution{};
    for (std::size_t i = 0; i < omitted.size(); ++i) {
        contribution[i] = diff(images[1], omitted[i]);
        if (contribution[i] < 20)
            throw std::runtime_error(std::string("Group omission shows fewer than 20 changed pixels: ") +
                                     actors[i]);
    }
    std::cout << "GROUP_IMAGES";
    for (std::size_t i = 0; i < images.size(); ++i)
        std::cout << ' ' << labels[i] << '=' << visible[i];
    std::cout << " fall_to_moving=" << motion;
    for (std::size_t i = 0; i < omitted.size(); ++i)
        std::cout << " omit_" << actors[i] << '=' << contribution[i];
    std::cout << " fall_reimpact=identical moving_repeat=identical\n";
}
} // namespace wild::animation
