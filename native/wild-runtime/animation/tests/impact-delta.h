#pragma once
#include "../motion-asset.h"
#include "../../motion/rise-ground.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <limits>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace wild::animation {
struct ImpactDelta {
    double hip, horizontal, vertical, maxJoint, maxRelative;
    std::size_t worst;
};
class ImpactDeltaReader {
    std::vector<std::array<double, 3>> pivots_;
    std::size_t hip_ = 0;

  public:
    explicit ImpactDeltaReader(const MotionAsset &asset) {
        const auto count = asset.rig.jointCount();
        if (!count || asset.jointNames.size() != count)
            throw std::invalid_argument("Invalid impact joint names");
        hip_ = count;
        pivots_.reserve(count);
        for (std::size_t i = 0; i < count; ++i) {
            std::string_view name = asset.jointNames[i];
            if (name.rfind("mixamorig", 0) == 0) {
                name.remove_prefix(9);
                if (!name.empty() && (name[0] == ':' || name[0] == '_'))
                    name.remove_prefix(1);
            }
            if (name == "Hips") {
                if (hip_ != count)
                    throw std::invalid_argument("Duplicate hip joint");
                hip_ = i;
            }
            const auto &ib = asset.rig.joints()[i].inverseBind;
            motion::Transform pivot{};
            if (!motion::shiftRise(pivot, ib, {-ib.v[12], -ib.v[13], -ib.v[14]}))
                throw std::invalid_argument("Singular joint bind");
            for (int k = 0; k < 3; ++k) {
                double residual = ib.v[12 + k];
                for (int j = 0; j < 3; ++j)
                    residual += ib.v[4 * j + k] * pivot.v[j];
                if (!std::isfinite(pivot.v[k]) || !std::isfinite(residual) || std::abs(residual) >= 1e-8)
                    throw std::invalid_argument("Invalid joint pivot");
            }
            pivots_.push_back({pivot.v[0], pivot.v[1], pivot.v[2]});
        }
        if (hip_ == count)
            throw std::invalid_argument("Missing hip joint");
    }
    bool compare(const motion::ActorPalette &native, const std::array<double, 3> &origin,
                 const float *matrices, std::size_t length, ImpactDelta &out) const noexcept {
        const std::size_t count = pivots_.size();
        if (!native.id || !native.data || !matrices || native.count != count ||
            count > std::numeric_limits<std::size_t>::max() / 16 || length != count * 16)
            return false;
        for (int k = 0; k < 3; ++k)
            if (!std::isfinite(native.origin[k]) || !std::isfinite(origin[k]))
                return false;
        for (std::size_t j = 0; j < count; ++j)
            for (std::size_t k = 0; k < 16; ++k)
                if (!std::isfinite(native.data[j].v[k]) || !std::isfinite(matrices[j * 16 + k]))
                    return false;
        auto delta = [&](std::size_t j, std::array<double, 3> &d) noexcept {
            for (int k = 0; k < 3; ++k) {
                d[k] = native.origin[k] + native.data[j].v[12 + k] - (origin[k] + matrices[j * 16 + 12 + k]);
                for (int n = 0; n < 3; ++n)
                    d[k] +=
                        pivots_[j][n] * (double(native.data[j].v[4 * n + k]) - matrices[j * 16 + 4 * n + k]);
                if (!std::isfinite(d[k]))
                    return false;
            }
            return true;
        };
        std::array<double, 3> h{};
        if (!delta(hip_, h))
            return false;
        ImpactDelta result{};
        result.hip = std::hypot(h[0], h[1], h[2]);
        result.horizontal = std::hypot(h[0], h[2]);
        result.vertical = h[1];
        for (std::size_t j = 0; j < count; ++j) {
            std::array<double, 3> d{};
            if (!delta(j, d))
                return false;
            const double distance = std::hypot(d[0], d[1], d[2]);
            const double relative = std::hypot(d[0] - h[0], d[1] - h[1], d[2] - h[2]);
            if (!std::isfinite(distance) || !std::isfinite(relative))
                return false;
            if (distance > result.maxJoint) {
                result.maxJoint = distance;
                result.worst = j;
            }
            if (relative > result.maxRelative)
                result.maxRelative = relative;
        }
        if (!std::isfinite(result.hip) || !std::isfinite(result.horizontal))
            return false;
        out = result;
        return true;
    }
};
} // namespace wild::animation
