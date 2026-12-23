#include "collider-asset.h"
#include <cmath>
#include <limits>

namespace wild::physics {
bool sampleGroup(const animation::SupportPoint *points, std::size_t n, const motion::Matrix *palette,
                 std::size_t count, const Segment &segment, Point *out, std::size_t capacity) noexcept {
    if (n == 0)
        return true;
    if (!points || !palette || !out || capacity < n || !count ||
        n > std::numeric_limits<std::size_t>::max() / sizeof(animation::SupportPoint))
        return false;
    for (double v : segment.start)
        if (!std::isfinite(v))
            return false;
    for (double v : segment.end)
        if (!std::isfinite(v))
            return false;
    double x = segment.end[0] - segment.start[0], y = segment.end[1] - segment.start[1],
           z = segment.end[2] - segment.start[2];
    const double length = std::hypot(x, y, z);
    if (!(length >= 1e-12) || !std::isfinite(length))
        return false;
    x /= length;
    y /= length;
    z /= length;
    double qx = -z, qy = 0, qz = x, qw = 1 + y;
    if (qw < 1e-8) {
        qx = 0;
        qy = 0;
        qz = -1;
        qw = 0;
    }
    const double qn = std::hypot(std::hypot(qx, qy), std::hypot(qz, qw));
    if (!(qn > 0) || !std::isfinite(qn))
        return false;
    qx /= qn;
    qy /= qn;
    qz /= qn;
    qw /= qn;
    const double cx = (segment.start[0] + segment.end[0]) * .5, cy = (segment.start[1] + segment.end[1]) * .5,
                 cz = (segment.start[2] + segment.end[2]) * .5;
    if (!std::isfinite(cx) || !std::isfinite(cy) || !std::isfinite(cz))
        return false;
    for (std::size_t i = 0; i < n; i++) {
        const auto &p = points[i];
        double sx = 0, sy = 0, sz = 0, sum = 0;
        for (float v : p.position)
            if (!std::isfinite(v))
                return false;
        for (int k = 0; k < 4; k++) {
            const double w = p.weights[k];
            const std::size_t id = p.joints[k];
            if (!std::isfinite(w) || w < 0 || id >= count)
                return false;
            sum += w;
            if (w == 0)
                continue;
            const auto &m = palette[id].v;
            for (double v : m)
                if (!std::isfinite(v))
                    return false;
            const double a = p.position[0], b = p.position[1], c = p.position[2],
                         den = m[3] * a + m[7] * b + m[11] * c + m[15];
            if (!std::isfinite(den) || den == 0)
                return false;
            sx += w * (m[0] * a + m[4] * b + m[8] * c + m[12]) / den;
            sy += w * (m[1] * a + m[5] * b + m[9] * c + m[13]) / den;
            sz += w * (m[2] * a + m[6] * b + m[10] * c + m[14]) / den;
        }
        if (std::abs(sum - 1) > .01)
            return false;
        x = sx - cx;
        y = sy - cy;
        z = sz - cz;
        const double tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
        Point result{x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz,
                     z + qw * tz + qx * ty - qy * tx};
        for (double v : result)
            if (!std::isfinite(v))
                return false;
        out[i] = result;
    }
    return true;
}
} // namespace wild::physics
