#pragma once
#include "../animation/motion-asset.h"
#include "../physics/impact-rotation.h"
#include "local-rotation.h"
#include <cmath>
#include <cctype>
#include <cstdint>
#include <string>
#include <vector>

namespace wild::motion {
class ImpactPose {
    const animation::MotionAsset &asset_;
    std::vector<Transform> current_;
    std::vector<physics::Quaternion> base_, last_, captured_;
    std::vector<bool> reactive_;
    PoseView view_{};
    std::uint64_t lastId_ = 0, proposedId_ = 0;
    double key_ = 0, proposedKey_ = 0;
    bool hasKey_ = false, proposedHasKey_ = false, ready_ = false, fresh_ = false, pending_ = false;

  public:
    explicit ImpactPose(const animation::MotionAsset &asset)
        : asset_(asset), current_(asset.rest.size()), base_(asset.rest.size()), last_(asset.rest.size()),
          captured_(asset.rest.size()), reactive_(asset.rest.size()) {
        std::size_t n = 0;
        for (std::size_t i = 0; i < reactive_.size() && i < asset.boneNames.size(); ++i) {
            std::string name = asset.boneNames[i];
            for (char &c : name)
                c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
            if ((name.find("spine") != std::string::npos || name.find("chest") != std::string::npos ||
                 name.find("head") != std::string::npos) &&
                n < 3) {
                reactive_[i] = true;
                ++n;
            }
        }
    }
    ImpactPose(const ImpactPose &) = delete;
    ImpactPose &operator=(const ImpactPose &) = delete;
    ImpactPose(ImpactPose &&) = delete;
    ImpactPose &operator=(ImpactPose &&) = delete;
    bool prepare(std::uint64_t id, const PoseView &pose, const Matrix *lionLocal, std::size_t lionSpine,
                 const physics::Response *response, double key) noexcept {
        ready_ = false;
        pending_ = false;
        view_ = {};
        if (!id || !pose.bones || pose.count != base_.size() || asset_.boneNames.size() != base_.size() ||
            (response && !std::isfinite(key)))
            return false;
        for (double v : pose.root.v)
            if (!std::isfinite(v))
                return false;
        for (double v : pose.model.v)
            if (!std::isfinite(v))
                return false;
        for (std::size_t i = 0; i < base_.size(); ++i) {
            for (double v : pose.bones[i].v)
                if (!std::isfinite(v))
                    return false;
            current_[i] = pose.bones[i];
        }
        if (lionLocal) {
            const auto &nodes = asset_.rig.nodes();
            if (lionSpine >= nodes.size() || !nodes[lionSpine].bone)
                return false;
            std::size_t index = 0;
            for (std::size_t i = 0; i < lionSpine; i++)
                if (nodes[i].bone)
                    ++index;
            physics::Quaternion q{};
            if (index >= base_.size() || !localRotation(lionLocal[lionSpine], q))
                return false;
            for (std::size_t k = 0; k < 4; k++)
                current_[index].v[k + 3] = q[k];
        }
        proposedId_ = id;
        proposedHasKey_ = id == lastId_ && hasKey_;
        proposedKey_ = key_;
        fresh_ = response && (!proposedHasKey_ || key != proposedKey_);
        if (fresh_) {
            proposedHasKey_ = true;
            proposedKey_ = key;
        }
        for (std::size_t i = 0; i < base_.size(); i++)
            base_[i] = physics::impact_rotation_detail::rotation(current_[i]);
        Transform model = pose.model;
        if (response) {
            for (std::size_t i = 0; i < current_.size(); i++) {
                if (response->blend >= 1 && !reactive_[i])
                    continue;
                const auto q = !fresh_         ? captured_[i]
                               : id == lastId_ ? last_[i]
                                               : physics::impact_rotation_detail::rotation(asset_.rest[i]);
                if (!physics::blendImpact(current_[i], q, reactive_[i], *response))
                    return false;
            }
            if (!physics::rotateImpactModel(model, *response))
                return false;
        }
        view_ = {pose.root, model, current_.data(), current_.size()};
        ready_ = true;
        pending_ = true;
        return true;
    }
    PoseView view() const noexcept { return ready_ ? view_ : PoseView{}; }
    void commit() noexcept {
        if (!pending_)
            return;
        // Transfer only rotations, after all terrain and palette checks succeeded.
        if (fresh_) {
            if (lastId_ == proposedId_)
                captured_.swap(last_);
            else
                for (std::size_t i = 0; i < captured_.size(); ++i)
                    captured_[i] = physics::impact_rotation_detail::rotation(asset_.rest[i]);
        }
        last_.swap(base_);
        pending_ = false;
        lastId_ = proposedId_;
        hasKey_ = proposedHasKey_;
        key_ = proposedKey_;
    }
};
} // namespace wild::motion
