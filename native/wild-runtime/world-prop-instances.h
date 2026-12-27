#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <utility>
#include <vector>
namespace wild::render {
struct WorldInstance {
    float x, y, z, scale, yaw, radius, scaleX, pad;
    float stretch() const { return scale * std::max(1.f, scaleX); }
};
static_assert(sizeof(WorldInstance) == 32);
// Both fixed and placed meshes upload consecutive slots in catalog order.
template <class Slots, size_t N>
bool instancePage(const Slots &slots, size_t first, size_t count,
                  std::vector<WorldInstance> &out, std::array<unsigned, N> &counts) {
    if (first >= slots.size() || !count || count > N || count > slots.size() - first)
        return false;
    size_t rows = 0;
    for (unsigned i = 0; i < count; ++i) {
        counts[i] = unsigned(slots[first + i].size());
        rows += counts[i];
    }
    out.clear();
    out.reserve(rows);
    for (unsigned i = 0; i < count; ++i) {
        const auto &group = slots[first + i];
        out.insert(out.end(), group.begin(), group.end());
    }
    return true;
}

class BiomeProps {
    std::array<std::vector<WorldInstance>, 20> slots_{};
    std::array<float, 20> maximum_{};
    static bool valid(const WorldInstance &v) {
        return std::isfinite(v.x) && std::isfinite(v.y) && std::isfinite(v.z) && std::isfinite(v.scale) &&
               v.scale > 0 && std::isfinite(v.yaw) && std::isfinite(v.radius) && v.radius >= 0;
    }
    bool add(int slot, const WorldInstance &v) {
        if (slot < 0 || slot >= 20 || !valid(v) || v.scaleX != 1.f || v.pad != 0.f)
            return false;
        slots_[size_t(slot)].push_back(v);
        maximum_[size_t(slot)] = std::max(maximum_[size_t(slot)], v.scale);
        return true;
    }

  public:
    template <class Chunks> bool assignChunks(const Chunks &chunks) {
        BiomeProps next;
        for (const auto &chunk : chunks)
            for (const auto &p : chunk.props)
                if (!next.add(p.slot, {p.x, p.y, p.z, p.scale, p.yaw, p.radius, 1, 0}))
                    return false;
        *this = std::move(next);
        return true;
    }
    bool assignRows(const void *data, size_t count) {
        if (count > 65536 || (!data && count))
            return false;
        BiomeProps next;
        const auto *src = static_cast<const unsigned char *>(data);
        for (size_t i = 0; i < count; ++i) {
            float f[7];
            std::memcpy(f, src + i * 7 * sizeof(float), sizeof f);
            if (!std::isfinite(f[6]) || f[6] < 0 || f[6] >= 20 || std::floor(f[6]) != f[6] ||
                !next.add(int(f[6]), {f[0], f[1], f[2], f[3], f[4], f[5], 1, 0}))
                return false;
        }
        *this = std::move(next);
        return true;
    }
    const std::vector<WorldInstance> &slot(size_t i) const { return slots_.at(i); }
    float maxScale(size_t i) const { return maximum_.at(i); }
    template <class Chunks> bool matches(const Chunks &chunks) const {
        std::array<size_t, 20> offsets{};
        for (const auto &chunk : chunks)
            for (const auto &p : chunk.props) {
                if (p.slot < 0 || p.slot >= 20)
                    return false;
                const auto idx = size_t(p.slot), n = offsets[idx]++;
                if (n >= slots_[idx].size())
                    return false;
                const auto &v = slots_[idx][n];
                if (p.x != v.x || p.y != v.y || p.z != v.z || p.scale != v.scale || p.yaw != v.yaw ||
                    p.radius != v.radius)
                    return false;
            }
        for (size_t i = 0; i < 20; ++i)
            if (offsets[i] != slots_[i].size())
                return false;
        return true;
    }
    // Each page visits only its slots. No intermediate wire rows or slot reindexing.
    template <size_t N>
    bool page(unsigned first, unsigned count, std::vector<WorldInstance> &out,
              std::array<unsigned, N> &counts) const {
        return instancePage(slots_, first, count, out, counts);
    }
};
} // namespace wild::render
