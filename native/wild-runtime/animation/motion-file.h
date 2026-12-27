#pragma once
#include "motion-asset.h"
#include "support.h"
#include "../resources/layout.h"
#include <filesystem>
#include <fstream>
#include <stdexcept>
#include <vector>

namespace wild::animation {
namespace motion_file_detail {
inline std::vector<std::uint8_t> readBounded(const std::filesystem::path &path, std::streamoff limit) {
    auto in = wild::resource::locate(path).stream(true);
    if (!in)
        throw std::runtime_error("Cannot open motion asset");
    const auto size = in.tellg();
    if (size <= 0 || size > limit)
        throw std::runtime_error("Invalid motion asset size");
    std::vector<std::uint8_t> bytes(static_cast<std::size_t>(size));
    in.seekg(0);
    if (!in.read(reinterpret_cast<char *>(bytes.data()), static_cast<std::streamsize>(bytes.size())))
        throw std::runtime_error("Cannot read motion asset");
    return bytes;
}
} // namespace motion_file_detail
inline MotionAsset loadMotionFile(const std::filesystem::path &path) {
    const auto bytes = motion_file_detail::readBounded(path, 32u * 1024u * 1024u);
    return readMotionAsset(bytes.data(), bytes.size());
}
inline SupportAsset loadSupportFile(const std::filesystem::path &path) {
    const auto bytes = motion_file_detail::readBounded(path, 8u * 1024u * 1024u);
    return readSupport(bytes.data(), bytes.size());
}
} // namespace wild::animation
