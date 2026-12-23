#pragma once
#include "../animation/motion-asset.h"
#include "../physics/ragdoll.h"
#include "local-rotation.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <string>
#include <vector>

namespace wild::motion {
// Generic BeastRecovery staging only: excludes limb IK and ground correction.
class BracePose {
    using Q = physics::Quaternion;
    struct Cloth {
        std::size_t node, bone;
        Q standing, crouch, fallenWorld, crouchWorld;
    };
    const animation::MotionAsset &asset_;
    std::vector<std::size_t> mapped_, boneOfNode_;
    std::vector<Transform> standing_, fallen_, crouch_, output_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> palette_;
    std::vector<Cloth> cloth_;
    Transform root_{}, model_{};
    PoseView view_{};
    bool bound_ = false;
    static bool suffix(const std::string &name, const char *end) {
        const std::string_view e(end);
        return name.size() >= e.size() &&
               name.compare(name.size() - e.size(), e.size(), e.data(), e.size()) == 0;
    }
    bool evaluate(const std::vector<Transform> &bones) noexcept {
        return asset_.rig.evaluate({root_, model_, bones.data(), bones.size()}, world_.data(), world_.size(),
                                   palette_.data(), palette_.size());
    }
    bool parentRotation(std::size_t node, Q &q) const noexcept {
        const auto parent = asset_.rig.nodes()[node].parent;
        if (parent >= 0)
            return static_cast<std::size_t>(parent) < world_.size() && localRotation(world_[parent], q);
        auto r = physics::impact_rotation_detail::rotation(root_),
             m = physics::impact_rotation_detail::rotation(model_);
        using namespace physics::impact_rotation_detail;
        if (!normalize(r) || !normalize(m))
            return false;
        q = product(r, m);
        return normalize(q);
    }
    bool modelRotation(Q &q) const noexcept {
        auto r = physics::impact_rotation_detail::rotation(root_),
             m = physics::impact_rotation_detail::rotation(model_);
        using namespace physics::impact_rotation_detail;
        if (!normalize(r) || !normalize(m))
            return false;
        q = product(r, m);
        return normalize(q);
    }
    static bool worldFold(const Q &parent, const Q &model, const Q &local, double angle, Q &result) noexcept {
        using namespace physics::impact_rotation_detail;
        // model * local-X-rotation * inverse(model) is rotation around model-world X.
        Q mi{-model[0], -model[1], -model[2], model[3]}, pi{-parent[0], -parent[1], -parent[2], parent[3]};
        result =
            product(pi, product(model, product(axis(0, angle * .5), product(mi, product(parent, local)))));
        return normalize(result);
    }

  public:
    BracePose(const animation::MotionAsset &asset, const physics::Links &links)
        : asset_(asset), boneOfNode_(asset.rig.nodeCount(), static_cast<std::size_t>(-1)),
          standing_(asset.rig.boneCount()), fallen_(asset.rig.boneCount()), crouch_(asset.rig.boneCount()),
          output_(asset.rig.boneCount()), world_(asset.rig.nodeCount()), palette_(asset.rig.jointCount()) {
        std::size_t bone = 0;
        for (std::size_t n = 0; n < asset.rig.nodes().size(); ++n)
            if (asset.rig.nodes()[n].bone)
                boneOfNode_[n] = bone++;
        if (bone != standing_.size() || asset.boneNames.size() != bone)
            throw std::invalid_argument("Invalid brace rig");
        for (const auto &link : links) {
            if (link.bone >= boneOfNode_.size() || boneOfNode_[link.bone] == static_cast<std::size_t>(-1))
                throw std::invalid_argument("Invalid brace link");
            const auto index = boneOfNode_[link.bone];
            if (std::find(mapped_.begin(), mapped_.end(), index) != mapped_.end())
                throw std::invalid_argument("Duplicate brace link");
            mapped_.push_back(index);
        }
        for (std::size_t n = 0; n < boneOfNode_.size(); ++n)
            if (boneOfNode_[n] != static_cast<std::size_t>(-1)) {
                const auto index = boneOfNode_[n];
                const auto &name = asset.boneNames[index];
                if (name.rfind("ClothRear_", 0) == 0 && suffix(name, "_01"))
                    cloth_.push_back({n, index, {}, {}, {}, {}});
            }
    }
    BracePose(const BracePose &) = delete;
    BracePose &operator=(const BracePose &) = delete;
    bool bind(const PoseView &standing, const PoseView &fallen) noexcept {
        bound_ = false;
        view_ = {};
        if (!standing.bones || !fallen.bones || standing.count != standing_.size() ||
            fallen.count != standing_.size() || standing.root.v != fallen.root.v ||
            standing.model.v != fallen.model.v)
            return false;
        for (double v : standing.root.v)
            if (!std::isfinite(v))
                return false;
        for (double v : standing.model.v)
            if (!std::isfinite(v))
                return false;
        for (std::size_t i = 0; i < standing_.size(); ++i) {
            for (double v : standing.bones[i].v)
                if (!std::isfinite(v))
                    return false;
            for (double v : fallen.bones[i].v)
                if (!std::isfinite(v))
                    return false;
            auto a = physics::impact_rotation_detail::rotation(standing.bones[i]);
            auto b = physics::impact_rotation_detail::rotation(fallen.bones[i]);
            if (!physics::impact_rotation_detail::normalize(a) ||
                !physics::impact_rotation_detail::normalize(b))
                return false;
            standing_[i] = standing.bones[i];
            fallen_[i] = fallen.bones[i];
            crouch_[i] = standing_[i];
        }
        root_ = standing.root;
        model_ = standing.model;
        if (!evaluate(fallen_))
            return false;
        for (auto &c : cloth_)
            if (!localRotation(world_[c.node], c.fallenWorld))
                return false;
        if (!evaluate(standing_))
            return false;
        Q modelQ{};
        if (!modelRotation(modelQ))
            return false;
        if (mapped_.empty())
            return false;
        crouch_[mapped_[0]].v[1] -= std::max(.4, standing_[mapped_[0]].v[1]) * .6;
        using namespace physics::impact_rotation_detail;
        for (auto index : mapped_) {
            const auto &name = asset_.boneNames[index];
            Q q = rotation(standing_[index]);
            if (!normalize(q))
                return false;
            if (suffix(name, "UpLeg"))
                q = product(q, axis(0, -.55 / 2));
            else if (suffix(name, "LeftLeg") || suffix(name, "RightLeg"))
                q = product(q, axis(0, 1.05 / 2));
            else if (suffix(name, "Spine")) {
                auto node = std::find(boneOfNode_.begin(), boneOfNode_.end(), index) - boneOfNode_.begin();
                Q parent{};
                if (!parentRotation(node, parent) || !worldFold(parent, modelQ, q, 1.3, q))
                    return false;
            } else if (suffix(name, "ForeArm"))
                q = product(q, axis(0, -.65 / 2));
            else if (suffix(name, "LeftArm") || suffix(name, "RightArm"))
                q = product(q, axis(2, (name.find("Left") != std::string::npos ? .3 : -.3) / 2));
            if (!normalize(q))
                return false;
            write(crouch_[index], q);
        }
        for (auto &c : cloth_) {
            Q parent{};
            c.standing = rotation(standing_[c.bone]);
            if (!normalize(c.standing) || !parentRotation(c.node, parent) ||
                !worldFold(parent, modelQ, c.standing, -1.2, c.crouch))
                return false;
            write(crouch_[c.bone], c.crouch);
        }
        if (!evaluate(crouch_))
            return false;
        for (auto &c : cloth_)
            if (!localRotation(world_[c.node], c.crouchWorld))
                return false;
        bound_ = true;
        return true;
    }
    PoseView sample(double seconds) noexcept {
        view_ = {};
        if (!bound_ || !std::isfinite(seconds) || seconds < 0)
            return {};
        using namespace physics::impact_rotation_detail;
        const double t = std::min(seconds / 1.9, 1.0);
        auto smooth = [](double x) {
            x = std::clamp(x, 0.0, 1.0);
            return x * x * (3 - 2 * x);
        };
        const double w = t < .42 ? smooth(t / .42) : smooth((t - .42) / .58);
        std::copy(standing_.begin(), standing_.end(), output_.begin());
        for (auto i : mapped_) {
            const auto &a = t < .42 ? fallen_[i] : crouch_[i], &b = t < .42 ? crouch_[i] : standing_[i];
            for (int k = 0; k < 3; ++k)
                output_[i].v[k] = a.v[k] + (b.v[k] - a.v[k]) * w;
            Q q{};
            if (!slerp(rotation(a), rotation(b), w, q))
                return {};
            write(output_[i], q);
            // Hands are pinned to their standing local orientation before IK.
            if (suffix(asset_.boneNames[i], "Hand"))
                for (int k = 3; k < 7; ++k)
                    output_[i].v[k] = standing_[i].v[k];
        }
        if (!evaluate(output_))
            return {};
        for (const auto &c : cloth_) {
            Q q{};
            if (t < .42) {
                Q parent{};
                if (!slerp(c.fallenWorld, c.crouchWorld, w, q) || !parentRotation(c.node, parent))
                    return {};
                parent[0] = -parent[0];
                parent[1] = -parent[1];
                parent[2] = -parent[2];
                q = product(parent, q);
                if (!normalize(q))
                    return {};
            } else if (!slerp(c.crouch, c.standing, w, q))
                return {};
            write(output_[c.bone], q);
            if (!evaluate(output_))
                return {};
        }
        view_ = {root_, model_, output_.data(), output_.size()};
        return view_;
    }
};
} // namespace wild::motion
