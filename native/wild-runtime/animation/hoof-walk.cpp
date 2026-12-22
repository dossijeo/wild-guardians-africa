#include "walk.h"
#include <algorithm>
#include <cmath>

namespace wild::animation {
bool plantHooves(const Rig &rig, const std::array<Hoof, 2> &feet, const Matrix *world, Matrix *local,
                 std::size_t count) noexcept {
    const auto &nodes = rig.nodes();
    if (!world || !local || count != rig.nodeCount() || nodes.size() != count || feet[0].node == feet[1].node)
        return false;
    double height[2];
    Matrix output[2];
    for (int i = 0; i < 2; i++) {
        const auto id = feet[i].node;
        if (id >= count || nodes[id].parent < 0 || static_cast<std::size_t>(nodes[id].parent) >= id)
            return false;
        const auto &m = world[id].v;
        const auto &p = world[nodes[id].parent].v;
        const auto &l = local[id].v;
        for (double v : m)
            if (!std::isfinite(v))
                return false;
        for (double v : p)
            if (!std::isfinite(v))
                return false;
        for (double v : l)
            if (!std::isfinite(v))
                return false;
        for (double v : feet[i].anchor)
            if (!std::isfinite(v))
                return false;
        for (double v : feet[i].normal)
            if (!std::isfinite(v))
                return false;
        height[i] = m[1] * feet[i].anchor[0] + m[5] * feet[i].anchor[1] + m[9] * feet[i].anchor[2] + m[13];
        if (!std::isfinite(height[i]))
            return false;
        output[i] = local[id];
    }
    const double lowest = std::min(height[0], height[1]);
    for (int i = 0; i < 2; i++) {
        const auto id = feet[i].node;
        const auto &m = world[id].v;
        const auto &p = world[nodes[id].parent].v;
        const auto &n = feet[i].normal;
        const double s0 = std::hypot(m[0], m[1], m[2]), s1 = std::hypot(m[4], m[5], m[6]),
                     s2 = std::hypot(m[8], m[9], m[10]);
        const double p0 = std::hypot(p[0], p[1], p[2]), p1 = std::hypot(p[4], p[5], p[6]),
                     p2 = std::hypot(p[8], p[9], p[10]);
        if (!(s0 > 0 && s1 > 0 && s2 > 0 && p0 > 0 && p1 > 0 && p2 > 0) ||
            !std::isfinite(s0 + s1 + s2 + p0 + p1 + p2))
            return false;
        double nx = m[0] / s0 * n[0] + m[4] / s1 * n[1] + m[8] / s2 * n[2];
        double ny = m[1] / s0 * n[0] + m[5] / s1 * n[1] + m[9] / s2 * n[2];
        double nz = m[2] / s0 * n[0] + m[6] / s1 * n[1] + m[10] / s2 * n[2];
        const double nl = std::hypot(nx, ny, nz);
        if (!(nl > 0) || !std::isfinite(nl))
            return false;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        const double t = std::max(0.0, std::min(1.0, (height[i] - lowest - .035) / (.14 - .035)));
        const double weight = 1 - t * t * (3 - 2 * t);
        double ax = nz, ay = 0, az = -nx, al = std::hypot(ax, az);
        const double dot = -ny, arc = std::atan2(al, dot);
        if (al < 1e-12) {
            if (dot >= 0 || weight == 0)
                continue;
            ax = 0;
            ay = nz;
            az = -ny;
            al = std::hypot(ay, az);
        }
        if (!(al > 0))
            return false;
        ax /= al;
        ay /= al;
        az /= al;
        const double co = std::cos(arc * weight), si = std::sin(arc * weight);
        const double ux = (p[0] * ax + p[1] * ay + p[2] * az) / p0,
                     uy = (p[4] * ax + p[5] * ay + p[6] * az) / p1,
                     uz = (p[8] * ax + p[9] * ay + p[10] * az) / p2;
        auto &dst = output[i].v;
        for (int col = 0; col < 3; col++) {
            const int o = col * 4;
            const double x = dst[o], y = dst[o + 1], z = dst[o + 2],
                         q = (ux * x + uy * y + uz * z) * (1 - co);
            dst[o] = x * co + (uy * z - uz * y) * si + ux * q;
            dst[o + 1] = y * co + (uz * x - ux * z) * si + uy * q;
            dst[o + 2] = z * co + (ux * y - uy * x) * si + uz * q;
        }
        for (double v : dst)
            if (!std::isfinite(v))
                return false;
    }
    local[feet[0].node] = output[0];
    local[feet[1].node] = output[1];
    return true;
}
} // namespace wild::animation
