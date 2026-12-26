#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <limits>

namespace wild::camera {
class View {
    std::array<double, 3> pos_{};
    std::array<double, 9> inverse_{};
    std::array<double, 16> projection_{};
    std::array<double, 256> exclusions_{};
    double near_ = 0, far_ = 0, rightX_ = 0, rightZ_ = 0;
    unsigned count_ = 0;
    void cameraPoint(double x, double y, double z, double *v) const noexcept {
        x -= pos_[0];
        y -= pos_[1];
        z -= pos_[2];
        v[0] = inverse_[0] * x + inverse_[3] * y + inverse_[6] * z;
        v[1] = inverse_[1] * x + inverse_[4] * y + inverse_[7] * z;
        v[2] = inverse_[2] * x + inverse_[5] * y + inverse_[8] * z;
    }
    void projected(const double *v, double *out) const noexcept {
        const auto &p = projection_;
        const double w = p[3] * v[0] + p[7] * v[1] + p[11] * v[2] + p[15];
        out[0] = (p[0] * v[0] + p[4] * v[1] + p[8] * v[2] + p[12]) / w;
        out[1] = (p[1] * v[0] + p[5] * v[1] + p[9] * v[2] + p[13]) / w;
    }

  public:
    // count is the number of four-double exclusion rectangles after the 25 camera values.
    bool open(const double *data, unsigned count) noexcept {
        if (!data || count > 64)
            return false;
        for (unsigned i = 0; i < 25 + 4 * count; ++i)
            if (!std::isfinite(data[i]))
                return false;
        if (data[23] <= 0 || data[24] <= data[23])
            return false;
        for (unsigned i = 0; i < count; ++i) {
            const auto *r = data + 25 + 4 * i;
            if (r[0] > r[1] || r[2] > r[3])
                return false;
        }
        View v;
        std::copy_n(data, 3, v.pos_.begin());
        std::copy_n(data + 7, 16, v.projection_.begin());
        v.near_ = data[23];
        v.far_ = data[24];
        v.count_ = count;
        std::copy_n(data + 25, 4 * count, v.exclusions_.begin());
        const double x = data[3], y = data[4], z = data[5], w = data[6];
        const double a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - z * w), c = 2 * (x * z + y * w),
                     d = 2 * (x * y + z * w), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z - x * w),
                     g = 2 * (x * z - y * w), h = 2 * (y * z + x * w), i = 1 - 2 * (x * x + y * y);
        v.rightX_ = a;
        v.rightZ_ = g;
        const double det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
        if (!std::isfinite(det))
            return false;
        if (det != 0)
            v.inverse_ = {(e * i - f * h) / det, (f * g - d * i) / det, (d * h - e * g) / det,
                          (c * h - b * i) / det, (a * i - c * g) / det, (b * g - a * h) / det,
                          (b * f - c * e) / det, (c * d - a * f) / det, (a * e - b * d) / det};
        for (double q : v.inverse_)
            if (!std::isfinite(q))
                return false;
        *this = v;
        return true;
    }
    double rightX() const noexcept { return rightX_; }
    double rightZ() const noexcept { return rightZ_; }
    void project(double x, double y, double z, double *out) const noexcept {
        double v[3];
        cameraPoint(x, y, z, v);
        projected(v, out);
    }
    double framePenalty(double x, double y, double z, double scale) const noexcept {
        double penalty = 0, minX = INFINITY, maxX = -INFINITY, minY = INFINITY, maxY = -INFINITY;
        for (double dx : {-1.4, 1.4})
            for (double dz : {-1.4, 1.4})
                for (double dy : {-1.2, 1.4}) {
                    double v[3], p[2];
                    cameraPoint(x + dx * scale, y + dy * scale, z + dz * scale, v);
                    if (-v[2] < near_ || -v[2] > far_) {
                        penalty += 1000;
                        continue;
                    }
                    projected(v, p);
                    minX = std::min(minX, p[0]);
                    maxX = std::max(maxX, p[0]);
                    minY = std::min(minY, p[1]);
                    maxY = std::max(maxY, p[1]);
                    penalty += std::max(0., std::abs(p[0]) - .92) + std::max(0., std::abs(p[1]) - .92);
                }
        for (unsigned j = 0; j < count_; ++j) {
            const double *r = exclusions_.data() + 4 * j;
            const double width = std::min(maxX, r[1]) - std::max(minX, r[0]);
            const double height = std::min(maxY, r[3]) - std::max(minY, r[2]);
            if (width > 0 && height > 0)
                penalty += 1 + width * height;
        }
        return penalty;
    }
};
// Input bounds followed by column-major model matrix; output oriented box and yaw.
inline bool volume(const double *data, double *out) noexcept {
    if (!data || !out)
        return false;
    for (int j = 0; j < 22; ++j)
        if (!std::isfinite(data[j]))
            return false;
    for (int j = 0; j < 3; ++j)
        if (data[j] > data[j + 3])
            return false;
    const double *e = data + 6;
    const double sx = std::hypot(e[0], e[2]), sy = std::abs(e[5]), sz = std::hypot(e[8], e[10]);
    if (!(std::min({sx, sy, sz}) > 0) || !std::isfinite(sx) || !std::isfinite(sy) || !std::isfinite(sz) ||
        std::abs(e[1]) > 1e-8 * sx || std::abs(e[4]) > 1e-8 * sy || std::abs(e[6]) > 1e-8 * sy ||
        std::abs(e[9]) > 1e-8 * sz || std::abs(e[0] * e[8] + e[2] * e[10]) > 1e-8 * sx * sz ||
        std::abs(e[3]) + std::abs(e[7]) + std::abs(e[11]) + std::abs(e[15] - 1) > 1e-8)
        return false;
    double center[3], half[3], result[7];
    for (int k = 0; k < 3; ++k) {
        center[k] = (data[k] + data[k + 3]) * .5;
        half[k] = (data[k + 3] - data[k]) * .5;
    }
    const double scales[3] = {sx, sy, sz};
    for (int k = 0; k < 3; ++k) {
        const double c = e[k] * center[0] + e[4 + k] * center[1] + e[8 + k] * center[2] + e[12 + k];
        result[k] = c - half[k] * scales[k];
        result[k + 3] = c + half[k] * scales[k];
    }
    result[6] = std::atan2(-e[2], e[0]);
    for (double q : result)
        if (!std::isfinite(q))
            return false;
    std::copy_n(result, 7, out);
    return true;
}
} // namespace wild::camera
