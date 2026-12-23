#pragma once
#include <array>
#include <cstddef>
#include <cstdint>

namespace wild::motion {
// Shared native layout. TRS uses xyz, quaternion xyzw, then scale xyz.
// Matrices are column-major. The translation of root travels with the instance.
struct alignas(16) Transform {
    std::array<double, 10> v{0,0,0, 0,0,0,1, 1,1,1};
};
struct alignas(16) Matrix {
    std::array<double, 16> v{1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1};
};
struct alignas(16) JointMatrix { std::array<float, 16> v; };
static_assert(sizeof(Transform) == 80 && sizeof(Matrix) == 128 && sizeof(JointMatrix) == 64);

// This view borrows the producer's matrices until its next update.
struct ActorPalette {
    std::uint64_t id;
    std::array<double, 3> origin;
    const JointMatrix *data;
    std::size_t count;
};

struct PoseView {
    Transform root, model;
    const Transform* bones = nullptr; // traversal order, owned by producer
    std::size_t count = 0;
};
} // namespace wild::motion
