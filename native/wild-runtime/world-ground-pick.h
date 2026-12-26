#pragma once
#include "world-frame.h"
#include <algorithm>
#include <cmath>
namespace wild {
template <class Height>
bool pickWorldGround(const WorldCamera &cam, int width, int height, float x, float y, float &hitX,
                     float &hitZ, Height heightAt) {
    if (width <= 0 || height <= 0 || !std::isfinite(x) || !std::isfinite(y))
        return false;
    constexpr float pi = 3.14159265358979323846f;
    struct V {
        float x, y, z;
    };
    auto norm = [](V a) {
        float n = std::sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
        return V{a.x / n, a.y / n, a.z / n};
    };
    auto cross = [](V a, V b) {
        return V{a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
    };
    const float pitch = std::clamp(cam.pitch, .08f, 1.48f), dist = std::clamp(cam.distance, 2.f, 300.f);
    V eye{cam.x + dist * std::sin(cam.yaw) * std::cos(pitch), cam.y + dist * std::sin(pitch),
          cam.z + dist * std::cos(cam.yaw) * std::cos(pitch)};
    V f = norm({cam.x - eye.x, cam.y - eye.y, cam.z - eye.z}), right = norm(cross(f, {0, 1, 0})),
      up = cross(right, f);
    float sx = (2 * x / width - 1) * float(width) / height * std::tan(20 * pi / 180),
          sy = (1 - 2 * y / height) * std::tan(20 * pi / 180);
    V ray = norm(
        {f.x + sx * right.x + sy * up.x, f.y + sx * right.y + sy * up.y, f.z + sx * right.z + sy * up.z});
    auto elevation = [&](float t) {
        float xx = eye.x + ray.x * t, zz = eye.z + ray.z * t;
        return eye.y + ray.y * t - heightAt(xx, zz);
    };
    float last = elevation(0), start = 0;
    if (!std::isfinite(last) || last < 0)
        return false;
    for (float t = .5f; t <= 450; t += .5f) {
        float h = elevation(t);
        if (!std::isfinite(h))
            return false;
        if (h <= 0) {
            float lo = start, hi = t;
            for (int i = 0; i < 16; i++) {
                float mid = (lo + hi) * .5f;
                float heightDelta = elevation(mid);
                if (!std::isfinite(heightDelta))
                    return false;
                if (heightDelta > 0)
                    lo = mid;
                else
                    hi = mid;
            }
            hitX = eye.x + ray.x * hi;
            hitZ = eye.z + ray.z * hi;
            return std::isfinite(hitX) && std::isfinite(hitZ);
        }
        start = t;
    }
    return false;
}
} // namespace wild
