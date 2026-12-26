#pragma once
#include <algorithm>
#include <cmath>
namespace wild {
struct GuideFlight {
    float x, y, z, yaw, scale, time, weight;
    float targetX, targetY, targetZ;
};
template <class Vec> Vec guideAim(const GuideFlight &f) {
    const float c = std::cos(f.yaw), s = std::sin(f.yaw);
    const float dx = f.targetX - f.x, dz = f.targetZ - f.z;
    return {(dx * c - dz * s) / f.scale, (f.targetY - f.y) / f.scale, (dx * s + dz * c) / f.scale};
}
template <class Camera, class Rect, class Height>
GuideFlight guideFlight(float tx, float ty, float tz, const Camera &cam, int w, int h, const Rect &portrait,
                        float age, float elapsed, bool reduced, Height heightAt) {
    const float pitch = std::clamp(cam.pitch, .08f, 1.48f);
    const float cp = std::cos(pitch), sp = std::sin(pitch), sy = std::sin(cam.yaw), cy = std::cos(cam.yaw);
    const float ex = cam.x + cam.distance * cp * sy, ey = cam.y + cam.distance * sp,
                ez = cam.z + cam.distance * cp * cy;
    const float angle = std::atan2(ex - tx, ez - tz);
    const float rightX = std::cos(angle), rightZ = -std::sin(angle);
    const float endX = tx - 2.55f * rightX, endZ = tz - 2.55f * rightZ;
    const float endY = std::max(ty, heightAt(endX, endZ)) + 2.54f;
    auto smooth = [](float v) {
        v = std::clamp(v, 0.f, 1.f);
        return v * v * (3 - 2 * v);
    };
    const float u = reduced ? 1.f : smooth(age / .85f);
    const float depth = std::min(cam.distance * .42f, 9.f);
    const float pixel = 2 * depth * std::tan(.34906585f) / std::max(1, h);
    const float side = (portrait.x + .5f * portrait.w - .5f * w) * pixel;
    const float up = (.5f * h - portrait.y - .5f * portrait.h) * pixel;
    const float startX = ex - depth * sy * cp + side * cy - up * sy * sp;
    const float startY = ey - depth * sp + up * cp;
    const float startZ = ez - depth * cy * cp - side * sy - up * cy * sp;
    const float x = startX + (endX - startX) * u, z = startZ + (endZ - startZ) * u;
    const float y = startY + (endY - startY) * u + 1.65f * 4 * u * (1 - u);
    const float scale = portrait.h * pixel / 1.12f * (1 - u) + 4.08f * u;
    return {x,
            y,
            z,
            std::atan2(ex - x, ez - z),
            scale,
            reduced ? 0.f : elapsed,
            reduced ? 1.f : smooth((age - .3f) / .6f),
            tx,
            ty,
            tz};
}
} // namespace wild
