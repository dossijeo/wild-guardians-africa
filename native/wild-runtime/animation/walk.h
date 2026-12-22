#pragma once
#include "wild-animation.h"

namespace wild::animation {
struct Hoof {
    std::size_t node;
    std::array<double, 3> anchor, normal;
};

// Bound to a prepared skeleton. The exclusive writer supplies local matrix
// storage for one actor at a time, reusable across an entire batch.
struct WalkCorrection {
    Matrix *local;
    std::size_t capacity;
    std::size_t spine;               // lion only
    const std::array<Hoof, 2> *feet; // non-null selects warthog instead
};

bool balanceLion(const Rig &, std::size_t spineNode, Matrix *local, std::size_t count) noexcept;
bool plantHooves(const Rig &, const std::array<Hoof, 2> &feet, const Matrix *world, Matrix *local,
                 std::size_t count) noexcept;
} // namespace wild::animation
