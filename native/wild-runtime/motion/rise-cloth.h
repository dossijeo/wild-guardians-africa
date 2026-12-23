#pragma once
#include "rise-ground.h"
#include <array>
#include <vector>
namespace wild::motion {
using ClothPoint = std::array<double, 3>;
struct ClothGroup {
    std::size_t node, bone;
    std::vector<std::size_t> samples;
};
struct ClothBinding {
    std::vector<ClothGroup> groups;
    std::vector<std::size_t> body;
};
ClothBinding bindCloth(const animation::MotionAsset &, const animation::SupportAsset &);
bool bendCloth(Transform &, const Matrix &parent, const Matrix &world, const ClothPoint &origin,
               const ClothPoint &lowest, double penetration, double weight) noexcept;
bool lowestCloth(const animation::SupportAsset &, const std::vector<std::size_t> &indices,
                 const JointMatrix *palette, std::size_t count, const ClothPoint &origin,
                 animation::Surface surface, void *context, ClothPoint &lowest, double &clearance) noexcept;
} // namespace wild::motion
