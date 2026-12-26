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
    AnimalMotion(const std::filesystem::path &dir, const std::string &name)
        : asset(animation::loadMotionFile(dir / (name + ".wgm2"))),
          support(animation::loadSupportFile(dir / (name + ".wgs1"))) {
        if (asset.species != name || support.species != name)
            throw std::runtime_error("Species mismatch");
    }
};
} // namespace wild::motion
