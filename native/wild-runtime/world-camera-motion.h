#pragma once
#include "world-frame.h"
#include <algorithm>
#include <cmath>
namespace wild {
inline void panCamera(WorldCamera &camera, float homeX, float homeZ, float dx, float dy) {
    float scale = camera.distance * .0017f, c = std::cos(camera.yaw), s = std::sin(camera.yaw);
    camera.x = std::clamp(camera.x + (-dx * c + dy * s) * scale, homeX - 48, homeX + 48);
    camera.z = std::clamp(camera.z + (dx * s + dy * c) * scale, homeZ - 48, homeZ + 48);
}
inline void orbitCamera(WorldCamera &camera, float dx, float dy) {
    camera.yaw -= dx * .006f;
    camera.pitch = std::clamp(camera.pitch - dy * .006f, .101f, 1.5058f);
}
inline void zoomCamera(WorldCamera &camera, float delta) {
    camera.distance = std::clamp(camera.distance * std::exp(-delta * .12f), 4.f, 65.f);
}
inline void pinchCamera(WorldCamera &camera, float homeX, float homeZ, float ox, float oy, float nx,
                        float ny) {
    constexpr float pi = 3.14159265358979323846f;
    float oldDist = std::hypot(ox, oy), newDist = std::hypot(nx, ny);
    panCamera(camera, homeX, homeZ, (nx - ox) * .5f, (ny - oy) * .5f);
    if (oldDist > 4 && newDist > 4) {
        camera.distance = std::clamp(camera.distance * oldDist / newDist, 4.f, 65.f);
        float da = std::atan2(ny, nx) - std::atan2(oy, ox);
        while (da > pi)
            da -= 2 * pi;
        while (da < -pi)
            da += 2 * pi;
        camera.yaw -= da;
    }
}
template <class Height> bool liftCamera(WorldCamera &camera, Height heightAt) {
    float vertical = camera.distance * std::sin(camera.pitch),
          horizontal = camera.distance * std::cos(camera.pitch);
    float dx = std::sin(camera.yaw) * horizontal, dz = std::cos(camera.yaw) * horizontal;
    const float ground = heightAt(camera.x, camera.z);
    camera.y = ground + .18f;
    const bool targetFinite = std::isfinite(ground);
    for (int i = 1; i <= 32; ++i) {
        float t = i / 32.f;
        float h = heightAt(camera.x + dx * t, camera.z + dz * t) + .18f + 1.82f * t - vertical * t;
        camera.y = std::max(camera.y, h);
    }
    return targetFinite;
}
} // namespace wild
