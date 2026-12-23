#pragma once
#include "ragdoll.h"

namespace wild::physics {
struct BodyState {
    Point center;
    Quaternion orientation;
};
using BodySnapshot = std::array<BodyState, 14>;
inline double bodyNorm(const Quaternion &q) noexcept {
    return std::hypot(std::hypot(q[0], q[1]), std::hypot(q[2], q[3]));
}
bool snapshotBodies(const Links &, const motion::Matrix *world, std::size_t count, const Point &origin,
                    const BodyFrame &captured, BodySnapshot &out) noexcept;
} // namespace wild::physics
