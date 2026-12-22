#pragma once
#include "palette-batch.h"
#include <cstdint>
#include <cstring>
#include <limits>

namespace wild::motion {
// Offsets are measured in float4s, four per matrix. No output is written on failure.
inline bool copyPalette(const PaletteBatch &batch, void *dst, std::size_t byteCapacity,
                        std::uint32_t *offsets, std::size_t offsetCount) noexcept {
    const auto count = batch.size(), used = batch.used();
    if (used > std::numeric_limits<std::size_t>::max() / sizeof(JointMatrix) ||
        count > std::numeric_limits<std::size_t>::max() / sizeof(std::uint32_t))
        return false;
    const auto bytes = used * sizeof(JointMatrix), offsetBytes = count * sizeof(std::uint32_t);
    if (byteCapacity < bytes || offsetCount < count || (bytes && (!dst || !batch.data())) ||
        (count && !offsets))
        return false;
    auto range = [](const void *ptr, std::size_t length, std::uintptr_t &begin,
                    std::uintptr_t &end) noexcept {
        begin = reinterpret_cast<std::uintptr_t>(ptr);
        if (length > std::numeric_limits<std::uintptr_t>::max() - begin)
            return false;
        end = begin + length;
        return true;
    };
    std::uintptr_t d, de, o, oe, s, se;
    if (!range(dst, bytes, d, de) || !range(offsets, offsetBytes, o, oe) ||
        !range(batch.data(), bytes, s, se))
        return false;
    auto overlap = [](std::uintptr_t a, std::uintptr_t ae, std::uintptr_t b, std::uintptr_t be) noexcept {
        return a < ae && b < be && a < be && b < ae;
    };
    if (overlap(d, de, o, oe) || overlap(d, de, s, se) || overlap(o, oe, s, se))
        return false;
    for (std::size_t i = 0; i < count; i++) {
        const auto first = batch.offset(i), n = batch.count(i);
        if (first > used || n > used - first || first > std::numeric_limits<std::uint32_t>::max() / 4u)
            return false;
    }
    if (bytes)
        std::memcpy(dst, batch.data(), bytes);
    for (std::size_t i = 0; i < count; i++)
        offsets[i] = static_cast<std::uint32_t>(batch.offset(i) * 4u);
    return true;
}
} // namespace wild::motion
