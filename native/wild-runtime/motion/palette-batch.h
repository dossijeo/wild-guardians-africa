#pragma once
#include "pose.h"
#include "../animation/wild-animation.h"
#include <algorithm>
#include <cmath>
#include <limits>
#include <cstddef>
#include <cstdint>
#include <stdexcept>
#include <vector>

namespace wild::motion {
// Single-owner batch. Failed evaluations can touch only the unpublished tail.
class PaletteBatch {
  public:
    PaletteBatch(std::size_t actors, std::size_t joints, std::size_t nodes)
        : entries_(actors), matrices_(joints), scratch_(nodes) {}
    void reset() noexcept {
        size_ = 0;
        used_ = 0;
    }
    bool append(std::uint64_t id, const animation::Rig &rig, const PoseView &pose,
                const animation::WalkCorrection *walk = nullptr) noexcept {
        if (!id || size_ >= entries_.size())
            return false;
        for (std::size_t i = 0; i < size_; ++i)
            if (entries_[i].id == id)
                return false;
        const auto count = rig.jointCount();
        if (!count || rig.nodeCount() > scratch_.size() || count > matrices_.size() - used_)
            return false;
        if (!rig.evaluate(pose, scratch_.data(), scratch_.size(), matrices_.data() + used_, count, walk))
            return false;
        entries_[size_] = {id, used_, count, {pose.root.v[0], pose.root.v[1], pose.root.v[2]}};
        ++size_;
        used_ += count;
        return true;
    }
    // Input must not overlap any part of this batch's matrix storage.
    bool appendPalette(std::uint64_t id, const std::array<double, 3> &origin, const JointMatrix *data,
                       std::size_t count, std::array<float, 2> contact = {}) noexcept {
        if (!id || !data || !count || size_ >= entries_.size() || count > matrices_.size() - used_)
            return false;
        for (std::size_t i = 0; i < size_; ++i)
            if (entries_[i].id == id)
                return false;
        for (double v : origin)
            if (!std::isfinite(v))
                return false;
        const auto start = reinterpret_cast<std::uintptr_t>(data);
        const auto base = reinterpret_cast<std::uintptr_t>(matrices_.data());
        constexpr auto max = std::numeric_limits<std::uintptr_t>::max();
        if (count > max / sizeof(JointMatrix) || matrices_.size() > max / sizeof(JointMatrix))
            return false;
        const auto bytes = count * sizeof(JointMatrix), storage = matrices_.size() * sizeof(JointMatrix);
        if (start > max - bytes || base > max - storage)
            return false;
        if (start < base + storage && base < start + bytes)
            return false;
        for (std::size_t i = 0; i < count; ++i)
            for (float v : data[i].v)
                if (!std::isfinite(v))
                    return false;
        std::copy_n(data, count, matrices_.data() + used_);
        entries_[size_] = {id, used_, count, origin, contact};
        ++size_;
        used_ += count;
        return true;
    }
    // Elevate only an actor's palette; its separately stored origin is unchanged.
    bool elevate(std::size_t i, double dy) noexcept {
        if (i >= size_ || !std::isfinite(dy) || dy < 0)
            return false;
        const auto start = entries_[i].offset, n = entries_[i].count;
        if (start > used_ || n > used_ - start)
            return false;
        const double limit = std::numeric_limits<float>::max();
        for (std::size_t j = 0; j < n; ++j) {
            const double value = static_cast<double>(matrices_[start + j].v[13]) + dy;
            if (!std::isfinite(value) || value > limit || value < -limit)
                return false;
        }
        for (std::size_t j = 0; j < n; ++j)
            matrices_[start + j].v[13] =
                static_cast<float>(static_cast<double>(matrices_[start + j].v[13]) + dy);
        return true;
    }
    std::size_t size() const noexcept { return size_; }
    std::size_t used() const noexcept { return used_; }
    const JointMatrix *data() const noexcept { return matrices_.data(); }
    std::uint64_t id(std::size_t i) const { return entry(i).id; }
    std::size_t offset(std::size_t i) const { return entry(i).offset; }
    std::size_t count(std::size_t i) const { return entry(i).count; }
    std::array<float, 2> contact(std::size_t i) const { return entry(i).contact; }
    std::array<double, 3> origin(std::size_t i) const { return entry(i).origin; }

  private:
    struct Entry {
        std::uint64_t id = 0;
        std::size_t offset = 0, count = 0;
        std::array<double, 3> origin{};
        std::array<float, 2> contact{};
    };
    const Entry &entry(std::size_t i) const {
        if (i >= size_)
            throw std::out_of_range("PaletteBatch index");
        return entries_[i];
    }
    std::vector<Entry> entries_;
    std::vector<JointMatrix> matrices_;
    std::vector<Matrix> scratch_;
    std::size_t size_ = 0, used_ = 0;
};
} // namespace wild::motion
