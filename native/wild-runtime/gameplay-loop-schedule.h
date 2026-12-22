#pragma once
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>

// The device cursor is monotonic. Only the source position wraps, skipping
// the head already played under the previous tail. Resolve on demand so that
// prefetch, cancelled requests and scene replacement use the same timeline.
namespace gameplay_loop {
struct Range {
    uint64_t start, end;
};
struct Slice {
    size_t window;
    bool wrap;
    Range source;
    uint64_t offset, start, end;
};
inline std::optional<Slice> locate(const std::vector<Range> &layout, uint64_t fade, uint64_t cursor) {
    if (layout.empty() || fade > layout.back().end / 2)
        return std::nullopt;
    const auto duration = layout.back().end;
    if (!fade && cursor >= duration)
        return std::nullopt;
    const auto period = duration - fade;
    const auto pos = cursor < duration ? cursor : fade + (cursor - duration) % period;
    if (pos >= period)
        return Slice{layout.size() - 1, true, {period, duration}, pos - period, cursor,
                     cursor + (duration - pos)};
    const auto it = std::upper_bound(layout.begin(), layout.end(), pos,
                                    [](uint64_t t, const Range &w) { return t < w.end; });
    if (it == layout.end() || it->start > pos)
        return std::nullopt;
    return Slice{size_t(it - layout.begin()), false, *it, pos - it->start, cursor,
                 cursor + (std::min(it->end, period) - pos)};
}
} // namespace gameplay_loop
