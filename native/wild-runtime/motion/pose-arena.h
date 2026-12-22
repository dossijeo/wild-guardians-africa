#pragma once
#include "pose.h"
#include <cstddef>
#include <cstdint>
#include <vector>

namespace wild::motion {
// Single-owner arena. Returned pointers and views stay valid until reset or
// destruction. The producer must finish writing before publishing a view.
class PoseArena {
    struct Entry {
        std::uint64_t id = 0;
        std::size_t offset = 0, count = 0;
        Transform root{}, model{};
    };
    std::vector<Entry> entries_;
    std::vector<Transform> bones_;
    std::size_t size_ = 0, used_ = 0;
    Entry *find(std::uint64_t id) noexcept {
        for (std::size_t i = 0; i < size_; ++i)
            if (entries_[i].id == id)
                return &entries_[i];
        return nullptr;
    }
    const Entry *find(std::uint64_t id) const noexcept {
        for (std::size_t i = 0; i < size_; ++i)
            if (entries_[i].id == id)
                return &entries_[i];
        return nullptr;
    }

  public:
    PoseArena(std::size_t actors, std::size_t bones) : entries_(actors), bones_(bones) {}
    void reset() noexcept {
        size_ = 0;
        used_ = 0;
    }
    Transform *reserve(std::uint64_t id, std::size_t count) noexcept {
        if (!id || !count || size_ == entries_.size() || count > bones_.size() - used_ || find(id))
            return nullptr;
        const auto start = used_;
        for (std::size_t i = 0; i < count; ++i)
            bones_[start + i] = Transform{};
        entries_[size_] = Entry{id, start, count, Transform{}, Transform{}};
        used_ += count;
        ++size_;
        return bones_.data() + start;
    }
    bool setPlacement(std::uint64_t id, const Transform &root, const Transform &model) noexcept {
        auto *e = find(id);
        if (!e || !id)
            return false;
        e->root = root;
        e->model = model;
        return true;
    }
    PoseView view(std::uint64_t id) const noexcept {
        const auto *e = id ? find(id) : nullptr;
        if (!e)
            return {};
        return {e->root, e->model, bones_.data() + e->offset, e->count};
    }
    std::size_t size() const noexcept { return size_; }
};
} // namespace wild::motion
