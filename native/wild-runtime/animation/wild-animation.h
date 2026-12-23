#pragma once
#include "../motion/pose.h"
#include <vector>

namespace wild::animation {
using motion::Matrix;
using motion::JointMatrix;
using motion::PoseView;

struct WalkCorrection;
struct Node { int parent; bool bone; Matrix local; };
struct Joint { std::size_t node; Matrix inverseBind; };

// Construct once per asset. Multiple jobs may share a rig, never their scratch.
class Rig {
public:
    Rig(std::vector<Node> nodes, std::vector<Joint> joints);
    const std::vector<Node>& nodes() const noexcept { return nodes_; }
    const std::vector<Joint>& joints() const noexcept { return joints_; }
    std::size_t nodeCount() const noexcept { return nodes_.size(); }
    std::size_t boneCount() const noexcept { return bones_; }
    std::size_t jointCount() const noexcept { return joints_.size(); }

    // Caller owns non-overlapping scratch and unpublished output (counts in matrices).
    // Only publish on success. A rejected sample may have written a partial palette.
    bool evaluate(const PoseView& pose, Matrix* scratch, std::size_t capacity,
                  JointMatrix* output, std::size_t outputCount,
                  const WalkCorrection* walk = nullptr) const noexcept;
private:
    std::vector<Node> nodes_;
    std::vector<Joint> joints_;
    std::size_t bones_ = 0;
};
} // namespace wild::animation
