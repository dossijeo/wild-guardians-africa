#pragma once
#include "wild-animation.h"
#include "clip.h"
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>
namespace wild::animation {
struct MotionAsset {
    std::string species;
    Rig rig;
    std::vector<std::string> boneNames, clipNames;
    std::vector<motion::Transform> rest;
    std::vector<Clip> clips;
    std::vector<std::string> jointNames;
};
MotionAsset readMotionAsset(const std::uint8_t *bytes, std::size_t size);
} // namespace wild::animation
