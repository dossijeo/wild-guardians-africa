#pragma once
#include "world-frame.h"
#include "world-scene.h"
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
inline void touchOrbit(WorldCamera &camera, float dx, float dy, int height) {
    if (height <= 0) return;
    const float gain = 3.f / height;
    camera.yaw += dx * gain;
    camera.pitch = std::clamp(camera.pitch - dy * gain, .101f, 1.5058f);
}

// Anchor the pinch midpoint on the horizontal plane through the camera target.
// The same 40-degree FOV and axes as pickWorldGround, without marching the mesh.
inline void pinchCamera(WorldCamera &camera, float homeX, float homeZ, int width, int height,
                        float otherX, float otherY, float ox, float oy, float nx, float ny) {
    if (width <= 0 || height <= 0 || !std::isfinite(otherX) || !std::isfinite(otherY)) return;
    const float oldDist = std::hypot(ox, oy), newDist = std::hypot(nx, ny);
    const float distance = camera.distance;
    if (std::min(oldDist, newDist) > height * .01f)
        camera.distance = std::clamp(distance * oldDist / newDist, 4.f, 65.f);
    const float tanHalfFov = std::tan(worldHalfFov);
    const float pitch = std::clamp(camera.pitch, .08f, 1.48f);
    const float sp = std::sin(pitch), cp = std::cos(pitch);
    const float y0 = (height - 2 * otherY - oy) * tanHalfFov / height;
    const float y1 = (height - 2 * otherY - ny) * tanHalfFov / height;
    const float x0 = (2 * otherX + ox - width) * tanHalfFov / height;
    const float x1 = (2 * otherX + nx - width) * tanHalfFov / height;
    // Near the horizon a ray may miss the plane. Keep motion finite there.
    const float a = distance / std::max(.25f, sp - y0 * cp);
    const float b = camera.distance / std::max(.25f, sp - y1 * cp);
    const float right = (a * x0 - b * x1) * sp, back = b * y1 - a * y0;
    const float c = std::cos(camera.yaw), s = std::sin(camera.yaw);
    camera.x = std::clamp(camera.x + c * right + s * back, homeX - 48, homeX + 48);
    camera.z = std::clamp(camera.z - s * right + c * back, homeZ - 48, homeZ + 48);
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
