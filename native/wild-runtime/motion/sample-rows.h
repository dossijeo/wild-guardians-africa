#pragma once
#include "palette-batch.h"
#include "../world-frame.h"
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <vector>

namespace wild::motion {
// Single-owner borrowed mapping. Clear before the batch is reset or destroyed.
class SampleRows {
    struct Row {
        std::size_t source = 0, index = 0, offset = 0, count = 0;
        std::uint64_t id = 0;
        std::array<double, 3> origin{};
    };
    std::array<Row, 128> rows_{};
    std::size_t size_ = 0;
    const PaletteBatch *batch_ = nullptr;
    bool current(const Row &r) const noexcept {
        if (!batch_ || r.index >= batch_->size() || batch_->id(r.index) != r.id ||
            batch_->offset(r.index) != r.offset || batch_->count(r.index) != r.count ||
            batch_->origin(r.index) != r.origin || !r.id || !r.count || r.offset > batch_->used() ||
            r.count > batch_->used() - r.offset)
            return false;
        for (double v : r.origin)
            if (!std::isfinite(v) || std::abs(v) > std::numeric_limits<float>::max())
                return false;
        return true;
    }
    bool matches(const Row &r, const WorldActor &a) const noexcept {
        const auto &m = a.model;
        if (!(m == "warthog" || m == "lion" || m == "hyena" || m == "buffalo" || m == "rhino") ||
            a.sampleId != r.id || a.motionId || !a.bones.empty() || a.clip.empty() || a.scale != 1 ||
            !std::isfinite(a.x) || !std::isfinite(a.y) || !std::isfinite(a.z) || !std::isfinite(a.yaw) ||
            !std::isfinite(a.time) || a.time < 0)
            return false;
        return static_cast<float>(r.origin[0]) == a.x && static_cast<float>(r.origin[2]) == a.z;
    }

  public:
    SampleRows() = default;
    SampleRows(const SampleRows &) = delete;
    SampleRows &operator=(const SampleRows &) = delete;
    void clear() noexcept {
        size_ = 0;
        batch_ = nullptr;
    }
    bool add(std::size_t sourceIndex, const PaletteBatch &batch) noexcept {
        if (size_ == rows_.size() || !batch.size() || (batch_ && batch_ != &batch) ||
            (size_ && sourceIndex <= rows_[size_ - 1].source) || batch.size() != size_ + 1)
            return false;
        const auto index = batch.size() - 1;
        Row r{sourceIndex,        index,           batch.offset(index),
              batch.count(index), batch.id(index), batch.origin(index)};
        if (!r.id || !r.count || r.offset > batch.used() || r.count > batch.used() - r.offset)
            return false;
        for (double v : r.origin)
            if (!std::isfinite(v) || std::abs(v) > std::numeric_limits<float>::max())
                return false;
        // PaletteBatch rejects duplicate IDs on append. valid() checks the complete mapping.
        batch_ = &batch;
        rows_[size_++] = r;
        return true;
    }
    bool valid(const std::vector<WorldActor> &source) const noexcept {
        if (!size_)
            return batch_ == nullptr;
        if (!batch_ || batch_->size() != size_)
            return false;
        for (std::size_t i = 0; i < size_; ++i)
            if (rows_[i].source >= source.size() || !current(rows_[i]) ||
                !matches(rows_[i], source[rows_[i].source]))
                return false;
        return true;
    }
  private:
    const Row *lookup(std::size_t sourceIndex) const noexcept {
        std::size_t lo = 0, hi = size_;
        while (lo < hi) {
            const auto mid = lo + (hi - lo) / 2;
            if (rows_[mid].source < sourceIndex)
                lo = mid + 1;
            else
                hi = mid;
        }
        return lo < size_ && rows_[lo].source == sourceIndex ? &rows_[lo] : nullptr;
    }
  public:
    const JointMatrix *palette(std::size_t sourceIndex, std::size_t count) const noexcept {
        const auto *r=lookup(sourceIndex);
        return r && current(*r) && r->count==count ? batch_->data()+r->offset : nullptr;
    }
    bool contains(std::size_t sourceIndex) const noexcept { return lookup(sourceIndex) != nullptr; }
    bool apply(std::size_t sourceIndex, WorldActor &destination) const noexcept {
        const auto *row = lookup(sourceIndex);
        if (!row) return true;
        const auto &r = *row;
        if (!batch_ || batch_->size() != size_ || !current(r) || !matches(r, destination) ||
            r.index > std::numeric_limits<std::uint32_t>::max())
            return false;
        destination.x = static_cast<float>(r.origin[0]);
        destination.y = static_cast<float>(r.origin[1]);
        destination.z = static_cast<float>(r.origin[2]);
        destination.yaw = 0;
        destination.motionId = r.id;
        destination.motionIndex = static_cast<std::uint32_t>(r.index);
        destination.clip.clear();
        return true;
    }
};
} // namespace wild::motion
