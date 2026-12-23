#pragma once
#include "../animation/motion-asset.h"
#include "../physics/impact-rotation.h"
#include "local-rotation.h"
#include "hip-chain.h"
#include "matrix.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace wild::motion {
// Single-owner transition; output views are retained until a successful sample/reset.
class ExitBlend {
    const animation::Rig &rig_;
    std::string_view species_;
    std::size_t hip_, node_;
    HipChain chain_;
    std::vector<Transform> source_, working_, published_;
    std::vector<Matrix> world_;
    std::vector<JointMatrix> workingPalette_, publishedPalette_;
    Transform sourceRoot_{}, sourceModel_{}, root_{}, model_{};
    physics::Point initialHip_{};
    physics::Quaternion initialRotation_{};
    std::uint64_t id_ = 0;
    double since_ = 0, duration_ = 0, last_ = 0;
    bool active_ = false, complete_ = false, pending_ = false, stagedComplete_ = false;
    Transform stagedRoot_{}, stagedModel_{};
    double stagedElapsed_ = 0;
    static bool valid(const Transform &t) noexcept {
        for (double v : t.v)
            if (!std::isfinite(v))
                return false;
        return t.v[7] > 0 && t.v[8] > 0 && t.v[9] > 0 &&
               std::abs(t.v[3] * t.v[3] + t.v[4] * t.v[4] + t.v[5] * t.v[5] + t.v[6] * t.v[6] - 1.) < 1e-5;
    }
    bool validPose(const PoseView &p) const noexcept {
        if (!p.bones || p.count != source_.size() || !valid(p.root) || !valid(p.model))
            return false;
        for (std::size_t i = 0; i < p.count; i++)
            if (!valid(p.bones[i]))
                return false;
        return true;
    }
    static bool blend(const Transform &a, const Transform &b, double t, Transform &out) noexcept {
        if (t == 0) {
            out = a;
            return true;
        }
        if (t == 1) {
            out = b;
            return true;
        }
        Transform value = a;
        for (int i : {0, 1, 2, 7, 8, 9})
            value.v[i] = a.v[i] + (b.v[i] - a.v[i]) * t;
        physics::Quaternion q{};
        if (!physics::impact_rotation_detail::slerp(physics::impact_rotation_detail::rotation(a),
                                                    physics::impact_rotation_detail::rotation(b), t, q))
            return false;
        physics::impact_rotation_detail::write(value, q);
        if (!valid(value))
            return false;
        out = value;
        return true;
    }
    bool evaluate(const PoseView &pose) noexcept {
        return rig_.evaluate(pose, world_.data(), world_.size(), workingPalette_.data(),
                             workingPalette_.size());
    }
    static bool localPoint(const Matrix &parent, const physics::Point &p, physics::Point &out) noexcept {
        const auto &m = parent.v;
        const double a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6],
                     i = m[10];
        const double det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
        if (!std::isfinite(det) || std::abs(det) < 1e-15)
            return false;
        const double x = p[0] - m[12], y = p[1] - m[13], z = p[2] - m[14];
        out = {((e * i - f * h) * x + (c * h - b * i) * y + (b * f - c * e) * z) / det,
               ((f * g - d * i) * x + (a * i - c * g) * y + (c * d - a * f) * z) / det,
               ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d) * z) / det};
        for (double v : out)
            if (!std::isfinite(v))
                return false;
        return true;
    }

    static std::size_t findHip(const animation::MotionAsset &asset) {
        std::size_t found = 0, index = 0;
        for (std::size_t i = 0; i < asset.boneNames.size(); ++i) {
            std::string_view n = asset.boneNames[i];
            if (n == "Hips" || n == "mixamorigHips" || n == "mixamorig:Hips" || n == "mixamorig_Hips") {
                index = i;
                ++found;
            }
        }
        if (found != 1 || index >= asset.rig.boneCount())
            throw std::invalid_argument("Missing exit hip");
        return index;
    }
    static std::size_t findNode(const animation::Rig &rig, std::size_t hip) {
        std::size_t bone = 0;
        for (std::size_t i = 0; i < rig.nodes().size(); ++i)
            if (rig.nodes()[i].bone && bone++ == hip)
                return i;
        throw std::invalid_argument("Missing exit hip node");
    }

  public:
    explicit ExitBlend(const animation::MotionAsset &asset)
        : rig_(asset.rig), species_(asset.species), hip_(findHip(asset)), node_(findNode(rig_, hip_)),
          chain_(rig_, node_), source_(rig_.boneCount()), working_(rig_.boneCount()),
          published_(rig_.boneCount()), world_(rig_.nodeCount()), workingPalette_(rig_.jointCount()),
          publishedPalette_(rig_.jointCount()) {}
    ExitBlend(const ExitBlend &) = delete;
    ExitBlend &operator=(const ExitBlend &) = delete;
    bool start(std::uint64_t id, const PoseView &source, double since, double duration = .3) noexcept {
        if (active_ || !id || !std::isfinite(since) || since < 0 || !std::isfinite(duration) ||
            duration <= 0 || !std::isfinite(since + duration) || since + duration <= since ||
            !validPose(source) || !evaluate(source))
            return false;
        physics::Quaternion q{};
        if (!localRotation(world_[node_], q))
            return false;
        const auto &m = world_[node_].v;
        physics::Point p{m[12] + source.root.v[0], m[13] + source.root.v[1], m[14] + source.root.v[2]};
        for (double v : p)
            if (!std::isfinite(v))
                return false;
        std::copy_n(source.bones, source.count, source_.data());
        std::copy_n(source.bones, source.count, published_.data());
        publishedPalette_.swap(workingPalette_);
        sourceRoot_ = root_ = source.root;
        sourceModel_ = model_ = source.model;
        initialHip_ = p;
        initialRotation_ = q;
        id_ = id;
        since_ = last_ = since;
        duration_ = duration;
        active_ = true;
        complete_ = false;
        return true;
    }
    bool stage(std::uint64_t id, const PoseView &target, double elapsed) noexcept {
        if (pending_ || !active_ || complete_ || id != id_ || !std::isfinite(elapsed) || elapsed < last_ ||
            !validPose(target))
            return false;
        const double t = elapsed >= since_ + duration_ ? 1. : (elapsed - since_) / duration_,
                     weight = t * t * (3 - 2 * t);
        Transform nextRoot{}, nextModel{};
        if (!blend(sourceRoot_, target.root, weight, nextRoot) ||
            !blend(sourceModel_, target.model, weight, nextModel))
            return false;
        if (t > 0 && t < 1) {
            Matrix targetParent{}, targetWorld{};
            if (!chain_.evaluate(target, targetParent, targetWorld))
                return false;
            const auto &m = targetWorld.v;
            const physics::Point targetHip{m[12] + target.root.v[0], m[13] + target.root.v[1],
                                           m[14] + target.root.v[2]};
            physics::Quaternion targetQ{}, worldQ{};
            if (!localRotation(targetWorld, targetQ) ||
                !physics::impact_rotation_detail::slerp(initialRotation_, targetQ, weight, worldQ))
                return false;
            physics::Point hip{};
            for (int k = 0; k < 3; k++)
                hip[k] = initialHip_[k] + (targetHip[k] - initialHip_[k]) * weight;
            for (std::size_t i = 0; i < working_.size(); i++)
                if (!blend(source_[i], target.bones[i], weight, working_[i]))
                    return false;
            PoseView blended{nextRoot, nextModel, working_.data(), working_.size()};
            Matrix parentWorld{}, blendedWorld{};
            if (!chain_.evaluate(blended, parentWorld, blendedWorld))
                return false;
            physics::Point relative{hip[0] - nextRoot.v[0], hip[1] - nextRoot.v[1], hip[2] - nextRoot.v[2]},
                local{};
            physics::Quaternion parentQ{};
            if (!localPoint(parentWorld, relative, local) || !localRotation(parentWorld, parentQ))
                return false;
            for (int k = 0; k < 3; k++)
                parentQ[k] = -parentQ[k];
            auto q = physics::impact_rotation_detail::product(parentQ, worldQ);
            if (!physics::impact_rotation_detail::normalize(q))
                return false;
            for (int k = 0; k < 3; k++)
                working_[hip_].v[k] = local[k];
            physics::impact_rotation_detail::write(working_[hip_], q);
        } else
            std::copy_n(t == 0 ? source_.data() : target.bones, working_.size(), working_.data());
        const PoseView next{nextRoot, nextModel, working_.data(), working_.size()};
        if (!evaluate(next))
            return false;
        stagedRoot_ = nextRoot;
        stagedModel_ = nextModel;
        stagedElapsed_ = elapsed;
        stagedComplete_ = t >= 1;
        pending_ = true;
        return true;
    }
    ActorPalette stagedPalette() const noexcept {
        return pending_ ? ActorPalette{id_,
                                       {stagedRoot_.v[0], stagedRoot_.v[1], stagedRoot_.v[2]},
                                       workingPalette_.data(),
                                       workingPalette_.size()}
                        : ActorPalette{};
    }
    void commit() noexcept {
        if (!pending_)
            return;
        published_.swap(working_);
        publishedPalette_.swap(workingPalette_);
        root_ = stagedRoot_;
        model_ = stagedModel_;
        last_ = stagedElapsed_;
        complete_ = stagedComplete_;
        pending_ = false;
    }
    void cancel() noexcept { pending_ = false; }
    bool sample(std::uint64_t id, const PoseView &target, double elapsed) noexcept {
        if (!stage(id, target, elapsed))
            return false;
        commit();
        return true;
    }
    void reset() noexcept {
        pending_ = false;
        active_ = complete_ = false;
        id_ = 0;
        since_ = last_ = duration_ = 0;
    }
    PoseView view() const noexcept {
        return active_ ? PoseView{root_, model_, published_.data(), published_.size()} : PoseView{};
    }
    ActorPalette actorPalette() const noexcept {
        return active_ ? ActorPalette{id_,
                                      {root_.v[0], root_.v[1], root_.v[2]},
                                      publishedPalette_.data(),
                                      publishedPalette_.size()}
                       : ActorPalette{};
    }
    std::string_view species() const noexcept { return species_; }
    double elapsed() const noexcept { return last_; }
    bool complete() const noexcept { return active_ && complete_; }
};
} // namespace wild::motion
