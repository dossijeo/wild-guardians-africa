#pragma once
#include "../animation/motion-file.h"
#include <filesystem>
#include <stdexcept>
#include <string>

namespace wild::motion {
// Immutable after construction; samplers retain separate per-owner state.
struct AnimalMotion {
    const animation::MotionAsset asset;
    const animation::SupportAsset support;
    static animation::MotionAsset motionFromMemory(const std::uint8_t *bytes, std::size_t size) {
        if (!bytes || !size || size > 32u * 1024u * 1024u)
            throw std::invalid_argument("Invalid motion buffer");
        return animation::readMotionAsset(bytes, size);
    }
    static animation::SupportAsset supportFromMemory(const std::uint8_t *bytes, std::size_t size) {
        if (!bytes || !size || size > 8u * 1024u * 1024u)
            throw std::invalid_argument("Invalid support buffer");
        return animation::readSupport(bytes, size);
    }
    AnimalMotion(const std::string &name, const std::uint8_t *motion, std::size_t motionBytes,
                 const std::uint8_t *supportBytes, std::size_t supportSize)
        : asset(motionFromMemory(motion, motionBytes)),
          support(supportFromMemory(supportBytes, supportSize)) {
        if (asset.species != name || support.species != name)
            throw std::runtime_error("Species mismatch");
    }
    AnimalMotion(const std::filesystem::path &dir, const std::string &name)
        : asset(animation::loadMotionFile(dir / (name + ".wgm2"))),
          support(animation::loadSupportFile(dir / (name + ".wgs1"))) {
        if (asset.species != name || support.species != name)
            throw std::runtime_error("Species mismatch");
    }
};
} // namespace wild::motion
