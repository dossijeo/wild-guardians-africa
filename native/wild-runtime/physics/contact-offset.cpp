#include "contact-offset.h"
#include <cmath>
#include <limits>

namespace wild::physics {
namespace {
bool validBox(const ContactBox &b) noexcept {
    for (int i = 0; i < 3; ++i)
        if (!std::isfinite(b.min[i]) || !std::isfinite(b.max[i]) || b.min[i] > b.max[i])
            return false;
    return true;
}
bool validList(ContactList list) noexcept {
    if (list.count && !list.data)
        return false;
    for (std::size_t i = 0; i < list.count; ++i)
        if (!validBox(list.data[i]))
            return false;
    return true;
}
bool overlap(const ContactBox &a, const ContactBox &b) noexcept {
    return a.max[0] >= b.min[0] && a.min[0] <= b.max[0] && a.max[1] >= b.min[1] && a.min[1] <= b.max[1] &&
           a.max[2] >= b.min[2] && a.min[2] <= b.max[2];
}
bool move(ContactBox &b, double x, double z) noexcept {
    b.min[0] += x;
    b.max[0] += x;
    b.min[2] += z;
    b.max[2] += z;
    return validBox(b);
}
} // namespace
bool resolveOffset(const ContactBox &bounds, const std::array<double, 3> &reference, ContactList solids,
                   const ContactList *peers, ShiftXZ &peerOffset, ContactResult &out) noexcept {
    if (!validBox(bounds) || !validList(solids) || (peers && !validList(*peers)))
        return false;
    for (double v : reference)
        if (!std::isfinite(v))
            return false;
    if (peers && (!std::isfinite(peerOffset.x) || !std::isfinite(peerOffset.z)))
        return false;
    const ContactList peerList = peers ? *peers : ContactList{};
    if (peerList.count > std::numeric_limits<std::size_t>::max() - solids.count)
        return false;
    ContactBox box = bounds;
    for (int i = 0; i < 3; ++i) {
        box.min[i] -= .015;
        box.max[i] += .015;
    }
    if (!validBox(box))
        return false;
    double x = peers ? peerOffset.x : 0, z = peers ? peerOffset.z : 0;
    if (!move(box, x, z))
        return false;
    const ContactList lists[2] = {peerList, solids};
    for (int pass = 0; pass < 4; ++pass)
        for (const auto &list : lists)
            for (std::size_t i = 0; i < list.count; ++i) {
                const auto &s = list.data[i];
                if (!s.active || !overlap(box, s))
                    continue;
                const double midX = s.min[0] / 2 + s.max[0] / 2, midZ = s.min[2] / 2 + s.max[2] / 2;
                const double dx =
                    reference[0] < midX ? s.min[0] - box.max[0] - 1e-5 : s.max[0] - box.min[0] + 1e-5;
                const double dz =
                    reference[2] < midZ ? s.min[2] - box.max[2] - 1e-5 : s.max[2] - box.min[2] + 1e-5;
                if (!std::isfinite(dx) || !std::isfinite(dz))
                    return false;
                const bool ox = reference[0] <= s.min[0] || reference[0] >= s.max[0];
                const bool oz = reference[2] <= s.min[2] || reference[2] >= s.max[2];
                const double sx = (ox && !oz) || (ox == oz && std::abs(dx) <= std::abs(dz)) ? dx : 0;
                const double sz = (oz && !ox) || (ox == oz && std::abs(dz) < std::abs(dx)) ? dz : 0;
                x += sx;
                z += sz;
                if (!std::isfinite(x) || !std::isfinite(z) || !move(box, sx, sz))
                    return false;
            }
    std::size_t unresolved = 0;
    for (const auto &list : lists)
        for (std::size_t i = 0; i < list.count; ++i)
            if (list.data[i].active && overlap(box, list.data[i]))
                ++unresolved;
    if (unresolved && peerList.count) {
        ShiftXZ fallback{};
        if (!move(box, -x, -z))
            return false;
        if (clearOffset(box, peerList, solids, fallback)) {
            if (!std::isfinite(fallback.x) || !std::isfinite(fallback.z))
                return false;
            x = fallback.x;
            z = fallback.z;
            unresolved = 0;
        }
    }
    ContactResult result{{x, z}, unresolved};
    if (peers)
        peerOffset = result.shift;
    out = result;
    return true;
}
} // namespace wild::physics
