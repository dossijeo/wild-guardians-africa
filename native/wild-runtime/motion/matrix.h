#pragma once
#include "pose.h"
namespace wild::motion {
// The origin travels separately for skinning, but child translations stay local.
inline Matrix compose(const Transform &t, bool origin = false) noexcept {
    const auto &[tx, ty, tz, x, y, z, w, sx, sy, sz] = t.v;
    return {{(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + w * z) * sx, 2 * (x * z - w * y) * sx, 0,
             2 * (x * y - w * z) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + w * x) * sy, 0,
             2 * (x * z + w * y) * sz, 2 * (y * z - w * x) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
             origin ? 0 : tx, origin ? 0 : ty, origin ? 0 : tz, 1}};
}

inline Matrix multiply(const Matrix &left, const Matrix &right) noexcept {
    Matrix result;
    const auto &a = left.v;
    const auto &b = right.v;
    for (int c = 0; c < 16; c += 4)
        for (int r = 0; r < 4; ++r)
            result.v[c + r] = a[r] * b[c] + a[4 + r] * b[c + 1] + a[8 + r] * b[c + 2] + a[12 + r] * b[c + 3];
    return result;
}
} // namespace wild::motion
