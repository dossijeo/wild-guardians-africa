#include "contact-offset.h"
#include <algorithm>
#include <cmath>
#include <limits>

namespace wild::physics {
namespace {
bool valid(const ContactBox &b) noexcept {
    for (int k = 0; k < 3; k++)
        if (!std::isfinite(b.min[k]) || !std::isfinite(b.max[k]) || b.min[k] > b.max[k])
            return false;
    return true;
}
bool crosses(const ContactBox &b, const ContactBox &s, double x, double z) noexcept {
    if (s.max[1] < b.min[1] || s.min[1] > b.max[1])
        return false;
    const double lo[2] = {s.min[0] - b.max[0], s.min[2] - b.max[2]},
                 hi[2] = {s.max[0] - b.min[0], s.max[2] - b.min[2]}, d[2] = {x, z};
    if (lo[0] <= 0 && hi[0] >= 0 && lo[1] <= 0 && hi[1] >= 0)
        return false;
    double enter = 0, exit = 1;
    for (int k = 0; k < 2; k++) {
        if (std::abs(d[k]) < 1e-10) {
            if (lo[k] > 0 || hi[k] < 0)
                return false;
            continue;
        }
        enter = std::max(enter, std::min(lo[k] / d[k], hi[k] / d[k]));
        exit = std::min(exit, std::max(lo[k] / d[k], hi[k] / d[k]));
        if (enter > exit)
            return false;
    }
    return enter <= exit && exit >= 0 && enter <= 1;
}
} // namespace
bool clearOffset(const ContactBox &padded, ContactList peers, ContactList solids, ShiftXZ &out) noexcept {
    if (!valid(padded) || (peers.count && !peers.data) || (solids.count && !solids.data) ||
        peers.count > std::numeric_limits<std::size_t>::max() - solids.count)
        return false;
    const std::size_t count = peers.count + solids.count;
    if (count > (std::numeric_limits<std::size_t>::max() - 1) / 2)
        return false;
    auto box = [&](std::size_t i) -> const ContactBox & {
        return i < peers.count ? peers.data[i] : solids.data[i - peers.count];
    };
    for (std::size_t i = 0; i < count; ++i)
        if (!valid(box(i)))
            return false;
    // Visit zero, then the low and high faces of each eligible box in input order.
    auto next = [&](std::size_t &cursor, int axis, double &v) {
        while (cursor <= 2 * count) {
            const auto face = cursor++;
            if (!face) {
                v = 0;
                return true;
            }
            const auto &s = box((face - 1) / 2);
            if (!s.active || s.max[1] < padded.min[1] || s.min[1] > padded.max[1])
                continue;
            v = (face % 2) ? s.min[axis] - padded.max[axis] - .015 : s.max[axis] - padded.min[axis] + .015;
            return true;
        }
        return false;
    };
    double best = std::numeric_limits<double>::infinity(), bx = 0, bz = 0, x, z;
    std::size_t i = 0;
    while (next(i, 0, x)) {
        if (!std::isfinite(x))
            return false;
        if (x * x >= best)
            continue;
        std::size_t j = 0;
        while (next(j, 2, z)) {
            const double score = x * x + z * z;
            if (!std::isfinite(z))
                return false;
            if (!std::isfinite(score) || score >= best)
                continue;
            bool blocked = false;
            for (std::size_t k = 0; k < count; k++) {
                const auto &s = box(k);
                if (!s.active || s.max[1] < padded.min[1] || s.min[1] > padded.max[1])
                    continue;
                if (padded.max[0] + x >= s.min[0] && padded.min[0] + x <= s.max[0] &&
                    padded.max[2] + z >= s.min[2] && padded.min[2] + z <= s.max[2]) {
                    blocked = true;
                    break;
                }
            }
            if (blocked)
                continue;
            for (std::size_t k = 0; k < solids.count; k++)
                if (solids.data[k].active && crosses(padded, solids.data[k], x, z)) {
                    blocked = true;
                    break;
                }
            if (!blocked) {
                best = score;
                bx = x;
                bz = z;
            }
        }
    }
    if (!std::isfinite(best))
        return false;
    out = {bx, bz};
    return true;
}
} // namespace wild::physics
