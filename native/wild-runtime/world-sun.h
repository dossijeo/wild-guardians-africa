#pragma once
#include "world-placement.h"
#include <algorithm>
#include <cmath>

namespace wild::sun {
struct V3 {
    float x, y, z;
};
struct Matrix {
    float x[16]{};
};
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 sub(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline V3 unit(V3 v) {
    float l = std::sqrt(dot(v, v));
    return l > 1e-8f ? V3{v.x / l, v.y / l, v.z / l} : V3{0, 1, 0};
}
// Proyección fija en espacio de luz; cubre la escena completa, no la cámara.
inline Matrix sunMatrix(const float bounds[4], float minY, float maxY) {
    V3 forward = unit({.4f, -.8f, -.6f});
    V3 right = unit(cross(forward, {0, 1, 0})), up = cross(right, forward);
    float lo[3] = {1e30f, 1e30f, 1e30f}, hi[3] = {-1e30f, -1e30f, -1e30f};
    for (int i = 0; i < 8; ++i) {
        V3 p{i & 1 ? bounds[2] : bounds[0], i & 2 ? maxY : minY, i & 4 ? bounds[3] : bounds[1]};
        float v[] = {dot(right, p), dot(up, p), dot(forward, p)};
        for (int j = 0; j < 3; ++j) {
            lo[j] = std::min(lo[j], v[j]);
            hi[j] = std::max(hi[j], v[j]);
        }
    }
    for (int j = 0; j < 3; ++j) {
        lo[j] -= 2;
        hi[j] += 2;
    }
    Matrix m;
    V3 axes[] = {right, up, forward};
    for (int row = 0; row < 3; ++row) {
        float k = (row == 2 ? 1.f : 2.f) / (hi[row] - lo[row]);
        m.x[row] = axes[row].x * k;
        m.x[4 + row] = axes[row].y * k;
        m.x[8 + row] = axes[row].z * k;
        m.x[12 + row] = row == 2 ? -lo[row] * k : -(hi[row] + lo[row]) / (hi[row] - lo[row]);
    }
    m.x[15] = 1;
    return m;
}

inline void addEntrance(const WorldItem &item, float *lamps, int &lamp) {
    if (lamp < 12 && (item.mesh.rfind("unit:", 0) == 0 || item.mesh.rfind("house:", 0) == 0)) {
        float *light = lamps + 4 * lamp++;
        light[0] = item.x + std::sin(item.yaw) * item.radius * .7f;
        light[1] = item.y + 1.65f;
        light[2] = item.z + std::cos(item.yaw) * item.radius * .7f;
        light[3] = item.mesh.rfind("house:", 0) == 0 ? 1.5f : 1.f;
    }
}
} // namespace wild::sun
