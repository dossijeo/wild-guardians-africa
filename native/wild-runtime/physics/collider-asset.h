#pragma once
#include "../animation/support.h"
#include "ragdoll.h"
#include <array>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>
namespace wild::physics {
struct ColliderAsset {
    std::string species;
    std::size_t jointCount;
    std::array<std::vector<animation::SupportPoint>, 14> groups;
};
ColliderAsset readColliders(const std::uint8_t *, std::size_t);
bool sampleGroup(const animation::SupportPoint *, std::size_t, const motion::Matrix *, std::size_t,
                 const Segment &, Point *, std::size_t) noexcept;
} // namespace wild::physics
