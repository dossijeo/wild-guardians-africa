#pragma once
#include "world-scene.h"
#include <algorithm>
#include <cmath>
namespace wild {
// Returns normalized device coordinates, including off-screen points for
// framing decisions. Points behind the near plane have no usable projection.
inline bool worldNdc(const float *vp, float x, float y, float z, float &u, float &v) {
    auto coord = [&](int row) { return vp[row]*x + vp[4+row]*y + vp[8+row]*z + vp[12+row]; };
    const float w = coord(3);
    if (!(w > .1f && w <= 450.f)) return false;
    u = coord(0)/w;
    v = coord(1)/w;
    return std::isfinite(u) && std::isfinite(v);
}

inline bool worldView(float x, float y, float z, float yaw, float pitch, float distance, int width,
                      int height, WorldScene &scene, float *vp) {
    if (!vp || width <= 0 || height <= 0 || !std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z) ||
        !std::isfinite(yaw) || !std::isfinite(pitch) || !std::isfinite(distance))
        return false;
    pitch = std::clamp(pitch, -1.50f, 1.48f);
    distance = std::clamp(distance, 2.f, 300.f);
    float ex = x + distance * std::sin(yaw) * std::cos(pitch), ey = y + distance * std::sin(pitch),
          ez = z + distance * std::cos(yaw) * std::cos(pitch);
    float fx = x - ex, fy = y - ey, fz = z - ez, len = std::sqrt(fx * fx + fy * fy + fz * fz);
    if (!std::isfinite(len) || len <= 1e-8f)
        return false;
    fx /= len;
    fy /= len;
    fz /= len;
    float rl = std::sqrt(fz * fz + fx * fx);
    if (rl <= 1e-8f || !std::isfinite(rl))
        return false;
    float rx = -fz / rl, rz = fx / rl, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    float v[16] = {};
    v[0] = rx;
    v[8] = rz;
    v[12] = -(rx * ex + rz * ez);
    v[1] = ux;
    v[5] = uy;
    v[9] = uz;
    v[13] = -(ux * ex + uy * ey + uz * ez);
    v[2] = fx;
    v[6] = fy;
    v[10] = fz;
    v[14] = -(fx * ex + fy * ey + fz * ez);
    v[15] = 1;
    float p[16] = {};
    float aspect = float(width) / height, k = 1 / std::tan(worldHalfFov);
    p[0] = k / aspect;
    p[5] = k;
    p[10] = 450.f / 449.9f;
    p[11] = 1;
    p[14] = -45.f / 449.9f;
    float result[16] = {};
    for (int c = 0; c < 4; c++)
        for (int r = 0; r < 4; r++)
            for (int j = 0; j < 4; j++)
                result[c * 4 + r] += p[j * 4 + r] * v[c * 4 + j];
    for (float value : result)
        if (!std::isfinite(value))
            return false;
    WorldScene next = scene;
    if (!setWorldView(next, fx, fy, fz, width, height))
        return false;
    next.eyeNight[0] = ex;
    next.eyeNight[1] = ey;
    next.eyeNight[2] = ez;
    scene = next;
    for (int i = 0; i < 16; i++)
        vp[i] = result[i];
    return true;
}
} // namespace wild
