#include "body-binding.h"
#include "../motion/matrix.h"
#include "../motion/local-rotation.h"
#include <cmath>
#include <stdexcept>
namespace wild::physics {
namespace {
bool valid(const motion::Transform &t) {
    for (double v : t.v)
        if (!std::isfinite(v))
            return false;
    return t.v[7] > 0 && t.v[8] > 0 && t.v[9] > 0;
}
bool invertPoint(const motion::Matrix &m, double x, double y, double z, Point &out) {
    const auto &a = m.v;
    x -= a[12];
    y -= a[13];
    z -= a[14];
    const double d = a[0] * (a[5] * a[10] - a[9] * a[6]) - a[4] * (a[1] * a[10] - a[9] * a[2]) +
                     a[8] * (a[1] * a[6] - a[5] * a[2]);
    if (!std::isfinite(d) || std::abs(d) < 1e-12)
        return false;
    out = {(x * (a[5] * a[10] - a[9] * a[6]) + y * (a[8] * a[6] - a[4] * a[10]) +
            z * (a[4] * a[9] - a[8] * a[5])) /
               d,
           (x * (a[9] * a[2] - a[1] * a[10]) + y * (a[0] * a[10] - a[8] * a[2]) +
            z * (a[8] * a[1] - a[0] * a[9])) /
               d,
           (x * (a[1] * a[6] - a[5] * a[2]) + y * (a[4] * a[2] - a[0] * a[6]) +
            z * (a[0] * a[5] - a[4] * a[1])) /
               d};
    return std::isfinite(out[0]) && std::isfinite(out[1]) && std::isfinite(out[2]);
}
} // namespace
BodyBinding::BodyBinding(const animation::MotionAsset &a, const Links &links)
    : asset_(a), boneAt_(a.rig.nodeCount(), -1), linkAt_(a.rig.nodeCount(), -1), saved_(a.rig.boneCount()),
      output_(a.rig.boneCount()), world_(a.rig.nodeCount()) {
    const auto &nodes = a.rig.nodes();
    int n = 0;
    for (std::size_t i = 0; i < nodes.size(); i++)
        if (nodes[i].bone)
            boneAt_[i] = n++;
    for (std::size_t i = 0; i < links.size(); i++) {
        auto id = links[i].bone;
        if (id >= nodes.size() || boneAt_[id] < 0 || linkAt_[id] >= 0)
            throw std::invalid_argument("Invalid binding links");
        linkAt_[id] = int(i);
    }
}
bool BodyBinding::bind(const motion::PoseView &pose, const BodyFrame &captured) noexcept {
    if (!pose.bones || pose.count != saved_.size() || !valid(pose.root) || !valid(pose.model))
        return false;
    for (std::size_t i = 0; i < pose.count; i++)
        if (!valid(pose.bones[i]))
            return false;
    std::array<Quaternion, 14> offsets{};
    std::size_t next = 0;
    for (const auto &part : captured) {
        if (!std::isfinite(part.length) || part.length <= 0)
            return false;
        auto q = part.offset;
        if (bodyNorm(q) < 1e-6 || !impact_rotation_detail::normalize(q))
            return false;
        offsets[next++] = q;
    }
    for (std::size_t i = 0; i < pose.count; i++)
        saved_[i] = pose.bones[i];
    hipLength_ = captured[0].length;
    offsets_ = offsets;
    view_ = {};
    bound_ = true;
    return true;
}
bool BodyBinding::apply(const motion::PoseView &input, const BodySnapshot &snapshot, double weight) noexcept {
    view_ = {};
    if (!bound_ || !input.bones || input.count != output_.size() || !valid(input.root) ||
        !valid(input.model) || !std::isfinite(weight) || weight < 0 || weight > 1)
        return false;
    for (std::size_t i = 0; i < input.count; i++)
        if (!valid(input.bones[i]))
            return false;
    for (const auto &s : snapshot) {
        for (double v : s.center)
            if (!std::isfinite(v))
                return false;
        const double n = bodyNorm(s.orientation);
        if (!std::isfinite(n) || n < 1e-12)
            return false;
    }
    for (std::size_t i = 0; i < input.count; i++)
        output_[i] = input.bones[i];
    const auto &nodes = asset_.rig.nodes();
    const auto root = motion::multiply(motion::compose(input.root, true), motion::compose(input.model));
    using namespace impact_rotation_detail;
    for (std::size_t id = 0; id < nodes.size(); id++) {
        const auto parent = nodes[id].parent;
        const auto &p = parent < 0 ? root : world_[parent];
        const int b = boneAt_[id], link = linkAt_[id];
        if (b >= 0 && link < 0 && weight > 0) {
            auto &t = output_[b];
            for (int k = 0; k < 3; k++)
                t.v[k] += (saved_[b].v[k] - t.v[k]) * weight;
            Quaternion q;
            if (!slerp(rotation(t), rotation(saved_[b]), weight, q))
                return false;
            write(t, q);
        }
        if (link >= 0 && weight > 0) {
            auto &t = output_[b];
            auto q = snapshot[link].orientation;
            if (!normalize(q))
                return false;
            if (link == 0) {
                const double l = hipLength_ / 2;
                const double vx = -2 * l * (q[0] * q[1] - q[3] * q[2]),
                             vy = -l * (1 - 2 * (q[0] * q[0] + q[2] * q[2])),
                             vz = -2 * l * (q[1] * q[2] + q[3] * q[0]);
                Point target;
                if (!invertPoint(p, snapshot[0].center[0] - input.root.v[0] + vx,
                                 snapshot[0].center[1] - input.root.v[1] + vy,
                                 snapshot[0].center[2] - input.root.v[2] + vz, target))
                    return false;
                for (int k = 0; k < 3; k++)
                    t.v[k] += (target[k] - t.v[k]) * weight;
            }
            const auto &offset = offsets_[link];
            Quaternion parentQ;
            if (!motion::localRotation(p, parentQ))
                return false;
            parentQ[0] *= -1;
            parentQ[1] *= -1;
            parentQ[2] *= -1;
            auto target = product(parentQ, product(q, offset));
            Quaternion blended;
            if (!slerp(rotation(t), target, weight, blended))
                return false;
            write(t, blended);
        }
        world_[id] = motion::multiply(p, b >= 0 ? motion::compose(output_[b]) : nodes[id].local);
        for (double value : world_[id].v)
            if (!std::isfinite(value))
                return false;
    }
    view_ = {input.root, input.model, output_.data(), output_.size()};
    return true;
}
} // namespace wild::physics
