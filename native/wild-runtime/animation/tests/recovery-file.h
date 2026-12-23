#pragma once
#include "../recovery.h"
#include "motion-file.h"

namespace wild::animation {
inline RecoveryClip loadRecovery(const MotionAsset &asset, const std::filesystem::path &directory) {
    const auto json = motion_file_detail::readBounded(directory / "recovery.json", 1u << 20);
    const auto bytes = motion_file_detail::readBounded(directory / "recovery.bin", 8u << 20);
    return readRecovery(std::string(json.begin(), json.end()), bytes.data(), bytes.size(), asset.species,
                        asset.boneNames);
}
} // namespace wild::animation
