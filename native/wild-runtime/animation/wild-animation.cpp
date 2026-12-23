#include "../motion/matrix.h"
#include "wild-animation.h"
#include "walk.h"
#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <utility>

namespace wild::animation {
namespace {
template<class T> bool valid(const T& value) noexcept {
    for (double x : value.v) if (!std::isfinite(x)) return false;
    return true;
}
} // namespace

Rig::Rig(std::vector<Node> nodes, std::vector<Joint> joints)
    : nodes_(std::move(nodes)), joints_(std::move(joints)) {
    if (joints_.empty()) throw std::invalid_argument("Empty animation skin");
    for (std::size_t i = 0; i < nodes_.size(); ++i) {
        const auto& n = nodes_[i];
        if (n.parent < -1 || (n.parent >= 0 && std::size_t(n.parent) >= i) || !valid(n.local))
            throw std::invalid_argument("Invalid animation hierarchy");
        if (n.bone) ++bones_;
    }
    std::vector<bool> used(nodes_.size());
    for (const auto& j : joints_) {
        if (j.node >= nodes_.size() || !nodes_[j.node].bone || used[j.node] || !valid(j.inverseBind))
            throw std::invalid_argument("Invalid animation joint");
        used[j.node] = true;
    }
}

bool Rig::evaluate(const PoseView& pose, Matrix* scratch, std::size_t capacity,
                   JointMatrix* output, std::size_t outputCount,
                   const WalkCorrection* walk) const noexcept {
    if (!scratch || !output || !pose.bones || !bones_ || pose.count != bones_ ||
        capacity < nodes_.size() || outputCount < joints_.size() ||
        !valid(pose.root) || !valid(pose.model)) return false;
    if (walk && (!walk->local || walk->local == scratch || walk->capacity < nodes_.size())) return false;
    const Matrix model = multiply(compose(pose.root, true), compose(pose.model));
    std::size_t next = 0;
    for (std::size_t i = 0; i < nodes_.size(); ++i) {
        const auto& node = nodes_[i];
        const Matrix& parent = node.parent < 0 ? model : scratch[node.parent];
        const Matrix local = node.bone ? compose(pose.bones[next++]) : node.local;
        if (walk) walk->local[i] = local;
        scratch[i] = multiply(parent, local);
        if (!valid(scratch[i])) return false;
    }
    if (walk) {
        Matrix* local = walk->local;
        const auto count = nodes_.size();
        std::size_t first = walk->spine;
        if (walk->feet) {
            const auto& feet = *walk->feet;
            if (!plantHooves(*this, feet, scratch, local, count)) return false;
            first = std::min(feet[0].node, feet[1].node);
        } else if (!balanceLion(*this, first, local, count)) return false;
        // The traversal is parent-first. No earlier node can be a descendant.
        for (std::size_t i = first; i < count; ++i) {
            const int parent = nodes_[i].parent;
            scratch[i] = multiply(parent < 0 ? model : scratch[parent], local[i]);
            if (!valid(scratch[i])) return false;
        }
    }
    for (std::size_t i = 0; i < joints_.size(); ++i) {
        const auto& joint = joints_[i];
        const Matrix palette = multiply(scratch[joint.node], joint.inverseBind);
        for (std::size_t k = 0; k < 16; ++k) {
            const double x = palette.v[k];
            if (!(std::abs(x) <= std::numeric_limits<float>::max())) return false;
            output[i].v[k] = static_cast<float>(x);
        }
    }
    return true;
}
} // namespace wild::animation
