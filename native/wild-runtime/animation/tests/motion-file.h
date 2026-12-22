#pragma once
#include "../motion-asset.h"
#include <filesystem>
#include <fstream>
#include <stdexcept>
#include <vector>

namespace wild::animation {
inline MotionAsset loadMotionFile(const std::filesystem::path &path) {
    std::ifstream in(path, std::ios::binary | std::ios::ate);
    if (!in)
        throw std::runtime_error("Cannot open motion asset");
    const auto size = in.tellg();
    if (size <= 0 || size > std::streamoff(32u * 1024u * 1024u))
        throw std::runtime_error("Invalid motion asset size");
    std::vector<std::uint8_t> bytes(static_cast<std::size_t>(size));
    in.seekg(0);
    if (!in.read(reinterpret_cast<char *>(bytes.data()), static_cast<std::streamsize>(bytes.size())))
        throw std::runtime_error("Cannot read motion asset");
    return readMotionAsset(bytes.data(), bytes.size());
}
} // namespace wild::animation
