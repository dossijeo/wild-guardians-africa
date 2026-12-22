#include "walk.h"
#include <array>
#include <cmath>

namespace wild::animation {
bool balanceLion(const Rig &rig, std::size_t spineNode, Matrix *local, std::size_t count) noexcept {
    const auto &nodes = rig.nodes();
    if (!local || count != nodes.size() || spineNode >= count)
        return false;
    std::array<std::size_t, 64> chain;
    std::size_t depth = 0;
    int parent = nodes[spineNode].parent;
    while (parent >= 0) {
        if (static_cast<std::size_t>(parent) >= count || depth == chain.size())
            return false;
        chain[depth++] = static_cast<std::size_t>(parent);
        const int next = nodes[parent].parent;
        if (next >= parent || next < -1)
            return false;
        parent = next;
    }
    auto valid = [](const Matrix &m) noexcept {
        for (double v : m.v)
            if (!std::isfinite(v))
                return false;
        return m.v[3] == 0 && m.v[7] == 0 && m.v[11] == 0 && m.v[15] == 1;
    };
    if (!valid(local[spineNode]))
        return false;
    const auto &target = local[spineNode].v;
    if (std::hypot(target[0], target[1], target[2]) <= 0 ||
        std::hypot(target[4], target[5], target[6]) <= 0 || std::hypot(target[8], target[9], target[10]) <= 0)
        return false;
    double x = 1, y = 0, z = 0;
    while (depth) {
        const auto &m = local[chain[--depth]];
        if (!valid(m))
            return false;
        const auto &a = m.v;
        const double sx = std::hypot(a[0], a[1], a[2]), sy = std::hypot(a[4], a[5], a[6]),
                     sz = std::hypot(a[8], a[9], a[10]);
        if (sx <= 0 || sy <= 0 || sz <= 0 || !std::isfinite(sx) || !std::isfinite(sy) || !std::isfinite(sz))
            return false;
        const double nx = (a[0] * x + a[1] * y + a[2] * z) / sx, ny = (a[4] * x + a[5] * y + a[6] * z) / sy,
                     nz = (a[8] * x + a[9] * y + a[10] * z) / sz;
        x = nx;
        y = ny;
        z = nz;
    }
    const double length = std::hypot(x, y, z);
    if (!std::isfinite(length) || length <= 0)
        return false;
    x /= length;
    y /= length;
    z /= length;
    constexpr double angle = 3.14159265358979323846 / 36.0;
    const double c = std::cos(angle), s = std::sin(angle), k = 1 - c;
    auto result = local[spineNode];
    auto &m = result.v;
    for (std::size_t col = 0; col < 12; col += 4) {
        const double a = m[col], b = m[col + 1], d = m[col + 2], dot = x * a + y * b + z * d;
        m[col] = a * c + (y * d - z * b) * s + x * dot * k;
        m[col + 1] = b * c + (z * a - x * d) * s + y * dot * k;
        m[col + 2] = d * c + (x * b - y * a) * s + z * dot * k;
    }
    if (!valid(result))
        return false;
    local[spineNode] = result;
    return true;
}
} // namespace wild::animation
