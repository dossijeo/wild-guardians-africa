#pragma once
#include "../motion/pose.h"
#include <array>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>
namespace wild::animation {
struct SupportPoint {
    std::array<float, 3> position;
    std::array<std::uint16_t, 4> joints;
    std::array<float, 4> weights;
};
struct SupportAsset {
    std::string species;
    std::size_t jointCount;
    std::vector<SupportPoint> ground, feet;
};
SupportAsset readSupport(const std::uint8_t *bytes, std::size_t size);
using Surface = double (*)(void *, double, double);
struct Lift {
    double ground, terrain;
};
// Reaction poses compute ground clearance before deformation, then sample
// only the feet using the deformed palette, which already includes that lift.
enum class LiftPass { Both, Ground, Feet };
bool measureLift(const SupportAsset &, const motion::JointMatrix *palette, std::size_t count,
                 const std::array<double, 3> &origin, Surface surface, void *context, Lift &out,
                 LiftPass pass = LiftPass::Both) noexcept;
} // namespace wild::animation
