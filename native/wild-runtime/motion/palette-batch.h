#pragma once
#include "pose.h"
#include "../animation/wild-animation.h"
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
                const animation::WalkCorrection* walk = nullptr) noexcept {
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
    std::size_t size() const noexcept { return size_; }
    std::size_t used() const noexcept { return used_; }
    const JointMatrix *data() const noexcept { return matrices_.data(); }
    std::uint64_t id(std::size_t i) const { return entry(i).id; }
    std::size_t offset(std::size_t i) const { return entry(i).offset; }
    std::size_t count(std::size_t i) const { return entry(i).count; }
    std::array<double, 3> origin(std::size_t i) const { return entry(i).origin; }

  private:
    struct Entry {
        std::uint64_t id = 0;
        std::size_t offset = 0, count = 0;
        std::array<double, 3> origin{};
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
