#pragma once
#include "../animation/wild-animation.h"
#include "matrix.h"
#include <cmath>
#include <cstddef>
#include <limits>
#include <stdexcept>
#include <vector>

namespace wild::motion {
// Borrows the immutable rig, which must outlive the chain.
class HipChain {
    struct Step {
        std::size_t node, ordinal;
    };
    const animation::Rig &rig_;
    std::vector<Step> path_;
    static constexpr std::size_t noBone = std::numeric_limits<std::size_t>::max();
    template <class T> static bool finite(const T &value) noexcept {
        for (double v : value.v)
            if (!std::isfinite(v))
                return false;
        return true;
    }

  public:
    HipChain(const animation::Rig &rig, std::size_t node) : rig_(rig) {
        const auto &nodes = rig.nodes();
        if (node >= nodes.size())
            throw std::invalid_argument("Hip node outside rig");
        // Parent indices precede their children. Size only the chain, then
        // assign bone ordinals in traversal order without a full-rig scratch table.
        std::size_t depth = 1;
        for (auto i = node; nodes[i].parent >= 0; i = std::size_t(nodes[i].parent))
            ++depth;
        path_.resize(depth);
        for (auto i = depth; i > 0; --i) {
            path_[i - 1] = {node, noBone};
            if (i > 1)
                node = std::size_t(nodes[node].parent);
        }
        std::size_t ordinal = 0, index = 0;
        for (auto &step : path_) {
            while (index < step.node)
                ordinal += nodes[index++].bone;
            if (nodes[step.node].bone)
                step.ordinal = ordinal;
        }
    }
    bool evaluate(const PoseView &pose, Matrix &parent, Matrix &world) const noexcept {
        if (&parent == &world || !pose.bones || !rig_.boneCount() || pose.count != rig_.boneCount() ||
            !finite(pose.root) || !finite(pose.model))
            return false;
        Matrix current = multiply(compose(pose.root, true), compose(pose.model));
        if (!finite(current))
            return false;
        Matrix previous{};
        for (const auto &step : path_) {
            const auto &node = rig_.nodes()[step.node];
            if (step.ordinal != noBone && step.ordinal >= pose.count)
                return false;
            const Matrix local = node.bone ? compose(pose.bones[step.ordinal]) : node.local;
            if (!finite(local))
                return false;
            previous = current;
            current = multiply(previous, local);
            if (!finite(current))
                return false;
        }
        parent = previous;
        world = current;
        return true;
    }
};
} // namespace wild::motion
