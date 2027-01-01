#pragma once
#include "rise-cloth.h"
#include "rise-contacts.h"
#include "matrix.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <vector>

namespace wild::motion {
// Allocate once for a concurrent rise. Immutable assets must outlive this workspace.
// A successful output is borrowed until the next sample or reset.
class RiseGrounding {
    const animation::Rig &rig_;
    const animation::SupportAsset &support_;
    std::size_t hip_, node_;
    double duration_, entry_ = 0;
    bool bound_ = false;
    Transform root_{}, model_{};
    std::vector<Transform> local_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> palette_;
    PoseView view_{};
    physics::ShiftXZ peerOffset_{};
    physics::ContactResult contact_{};
    ClothBinding cloth_;

    // Each correction changes the skin seen by the next joint, including
    // descendants sharing the same support point.
    bool resolveCloth(const PoseView &result, const Matrix &parent, const ClothPoint &origin, double age,
                      animation::Surface surface, void *context) noexcept {
        if (cloth_.groups.empty() || cloth_.body.size() == support_.ground.size() || age >= 4.05)
            return true;
        const auto smooth = [](double t) {
            t = std::clamp(t, 0., 1.);
            return t * t * (3 - 2 * t);
        };
        const double weight = smooth(age / .65) * (1 - smooth((age - 3.75) / .30));
        const auto lowest = [&](const auto &ids, ClothPoint &point, double &gap) {
            return lowestCloth(support_, ids, palette_.data(), palette_.size(), origin, surface, context,
                               point, gap);
        };
        ClothPoint point{};
        double gap;
        if (!cloth_.body.empty()) {
            if (!lowest(cloth_.body, point, gap) || !liftRise(local_[hip_], parent, (.01 - gap) * weight) ||
                !evaluate(result))
                return false;
        }
        for (int pass = 0; pass < 2; ++pass) {
            for (const auto &group : cloth_.groups) {
                if (group.samples.empty())
                    continue;
                if (!lowest(group.samples, point, gap))
                    return false;
                if (gap >= .015)
                    continue;
                const auto id = rig_.nodes()[group.node].parent;
                const auto p =
                    id < 0 ? multiply(compose(result.root, true), compose(result.model)) : world_[id];
                auto &bone = local_[group.bone];
                const auto before = bone.v;
                if (!bendCloth(bone, p, world_[group.node], origin, point, .015 - gap, weight))
                    return false;
                if (bone.v != before && !evaluate(result))
                    return false;
            }
        }
        return true;
    }

    bool evaluate(const PoseView &result) noexcept {
        return rig_.evaluate(result, world_.data(), world_.size(), palette_.data(), palette_.size());
    }

  public:
    RiseGrounding(const animation::MotionAsset &asset, const animation::RecoveryClip &clip,
                  const animation::SupportAsset &support)
        : rig_(asset.rig), support_(support), hip_(clip.hip), node_(0), duration_(clip.duration),
          local_(rig_.boneCount()), world_(rig_.nodeCount()), palette_(rig_.jointCount()),
          cloth_(bindCloth(asset, support)) {
        if (clip.species != asset.species || support.species != asset.species ||
            support.jointCount != palette_.size() || support.ground.empty() || !support.feet.empty() ||
            hip_ >= local_.size() || clip.bones != local_.size() || asset.boneNames.at(hip_) != "Hips")
            throw std::invalid_argument("Incompatible recovery support");
        std::size_t bone = 0;
        for (; node_ < world_.size(); ++node_)
            if (rig_.nodes()[node_].bone && bone++ == hip_)
                break;
        if (node_ == world_.size())
            throw std::invalid_argument("Missing recovery hip");
    }
    RiseGrounding(const RiseGrounding &) = delete;
    RiseGrounding &operator=(const RiseGrounding &) = delete;
    void reset() noexcept {
        view_ = {};
        bound_ = false;
        peerOffset_ = {};
    }
    std::size_t hipNode() const noexcept { return node_; }
    const Matrix &hipMatrix() const noexcept { return world_[node_]; }
    const ClothBinding &cloth() const noexcept { return cloth_; }
    const physics::ContactResult *contacts() const noexcept { return view_.bones ? &contact_ : nullptr; }
    PoseView view() const noexcept { return view_; }
    const JointMatrix *palette() const noexcept { return view_.bones ? palette_.data() : nullptr; }

    // Bind clearance at age zero for each new fall. A failed sample never
    // publishes partially corrected matrices or replaces the entry clearance.
    bool sample(const PoseView &pose, double age, animation::Surface surface, void *context,
                const RiseContacts *obstacles = nullptr) noexcept {
        view_ = {};
        if (!surface || !std::isfinite(age) || age < 0 || !pose.bones || pose.bones == local_.data() ||
            pose.count != local_.size())
            return false;
        if (age > 0 && (!bound_ || pose.root.v != root_.v || pose.model.v != model_.v))
            return false;
        const std::array<double, 3> origin{pose.root.v[0], pose.root.v[1], pose.root.v[2]};
        std::copy_n(pose.bones, pose.count, local_.data());
        auto result = pose;
        result.bones = local_.data();
        if (!evaluate(result))
            return false;
        const auto id = rig_.nodes()[node_].parent;
        const auto parent = id < 0 ? multiply(compose(result.root, true), compose(result.model)) : world_[id];
        if (age > 0) {
            const auto prior = local_[hip_].v;
            if (!orientRise(local_[hip_], parent, world_[node_], origin, age, duration_, surface, context))
                return false;
            if (local_[hip_].v != prior && !evaluate(result))
                return false;
            if (!resolveCloth(result, parent, origin, age, surface, context))
                return false;
        }
        // Predict height only when another animal may overlap this pose. Stage
        // the accumulated displacement until the final terrain query succeeds.
        auto memory = age == 0 ? physics::ShiftXZ{} : peerOffset_;
        physics::ContactResult contact{};
        const double target = riseTarget(entry_, age);
        double clearance = 0;
        auto measure = [&] {
            return riseClearance(support_, palette_.data(), palette_.size(), origin, surface, context,
                                 clearance);
        };
        bool measured = false;
        if (age > 0 && obstacles) {
            const auto &c = *obstacles;
            physics::ContactBox bounds;
            if ((c.solids.count && !c.skin) ||
                !riseEnvelope(support_, c.solids.count ? c.skin : nullptr, palette_.data(), palette_.size(),
                              origin, bounds))
                return false;
            if (c.peers && c.peers->count) {
                if (!measure())
                    return false;
                measured = true;
            }
            if (!separateRise(local_[hip_], parent, bounds, measured ? target - clearance : 0, c, memory,
                              contact))
                return false;
            if (contact.shift.x != 0 || contact.shift.z != 0) {
                if (!evaluate(result))
                    return false;
                measured = false;
            }
        }
        if (!measured && !measure())
            return false;
        if (age == 0) {
            entry_ = clearance;
            root_ = pose.root;
            model_ = pose.model;
            bound_ = true;
        } else {
            const double dy = target - clearance;
            if (!liftRise(local_[hip_], parent, dy) || !evaluate(result))
                return false;
        }
        contact_ = contact;
        peerOffset_ = memory;
        view_ = result;
        return true;
    }
};
} // namespace wild::motion
