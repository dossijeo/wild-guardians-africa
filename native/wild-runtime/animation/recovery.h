#pragma once
#include "motion-asset.h"
#include <array>
namespace wild::animation {
struct RecoveryClip {
    Clip clip;
    std::size_t bones, hip;
    std::array<double, 3> endHip;
    double duration;
    std::string species;
};
RecoveryClip readRecovery(const std::string &manifestJson, const std::uint8_t *bytes, std::size_t size,
                          const std::string &species, const std::vector<std::string> &boneNames);
enum class RecoveryEntry { authored, brace };
bool sampleRecovery(const RecoveryClip &, double age, const motion::Transform *standing,
                    const motion::Transform *fallen, motion::Transform *out, std::size_t count,
                    RecoveryEntry path = RecoveryEntry::authored) noexcept;
} // namespace wild::animation
