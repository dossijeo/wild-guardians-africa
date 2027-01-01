#pragma once
#include "world-frame.h"
#include "world-scene.h"
#include <algorithm>
#include <cmath>
namespace wild {
struct HomeTarget { float x,y,z; bool built; };
inline HomeTarget primaryHome(float x,float z,const std::vector<WorldItem> &items) {
    for (const auto &item:items)
        if (item.mesh.rfind("house:",0)==0) return {item.x,item.y,item.z,true};
    return {x,0,z,false};
}
inline float cameraScale(int width, int height) {
    return std::clamp(float(height) / std::max(width, 1), 1.f, 1.55f);
}
inline void resizeOrbit(WorldCamera &camera, float previous, float scale) {
    camera.distance = std::clamp(camera.distance * scale / previous, 4.f, 65.f);
}
// Framing is established once on entry. Later building changes must not
// drag the camera away from a manual orbit or a tutorial target.
inline void villageFocus(float &x, float &z, int biome, bool built, const std::vector<WorldItem> &items) {
    if (biome != 4 || built || items.empty()) return;
    // In the canyon the village origin lies at one end of two rows.
    float minX = x, maxX = x, minZ = z, maxZ = z;
    for (const auto &item : items) {
        minX = std::min(minX, item.x);
        maxX = std::max(maxX, item.x);
        minZ = std::min(minZ, item.z);
        maxZ = std::max(maxZ, item.z);
    }
    x = (minX + maxX) * .5f;
    z = (minZ + maxZ) * .5f;
}
template <class Height>
inline WorldCamera homeOrbit(float x, float z, int biome, bool populated, float scale, Height heightAt) {
    if (biome == 4) {
        // Look along the canyon floor. A settlement may be
        // on either bank. Sample the resident home mesh only on entry/reset.
        WorldCamera view{x, 0, z, 0, .36f, 35.f * scale};
        const float reach = view.distance * std::cos(view.pitch);
        float best = INFINITY;
        for (int i = -7; i <= 7; ++i) {
            const float yaw = i * .1f;
            const float dx = std::sin(yaw) * reach, dz = std::cos(yaw) * reach;
            const float eye = heightAt(x + dx, z + dz);
            const float mid = heightAt(x + dx * .5f, z + dz * .5f);
            if (!std::isfinite(eye) || !std::isfinite(mid)) continue;
            const float cost = eye + .5f * mid + .25f * std::abs(yaw);
            if (cost < best) {
                best = cost;
                view.yaw = yaw;
            }
        }
        return view;
    }
    const bool village = populated && biome == 0;
    return {x, 0, z, .5f, village ? .72f : .4107963f,
            std::min(65.f, (village ? 25.f : 38.f) * scale)};
}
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
    camera.yaw -= dx * gain;
    camera.pitch = std::clamp(camera.pitch + dy * gain, .101f, 1.5058f);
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
