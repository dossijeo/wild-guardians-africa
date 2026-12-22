#pragma once
#include "world-frame.h"
#include <algorithm>
#include <cmath>
// Keeps the final eye and horizontal heading fixed, matching the web sky target.
inline WorldCamera worldRevealCamera(const WorldCamera &finalCamera, float progress) {
    if (!std::isfinite(progress))
        progress = 0;
    const float t = std::clamp(progress, 0.f, 1.f);
    if (t >= 1.f)
        return finalCamera;
    const float u = t * t * (3.f - 2.f * t), d = finalCamera.distance;
    const float eyeX = finalCamera.x + std::sin(finalCamera.yaw) * std::cos(finalCamera.pitch) * d;
    const float eyeY = finalCamera.y + std::sin(finalCamera.pitch) * d;
    const float eyeZ = finalCamera.z + std::cos(finalCamera.yaw) * std::cos(finalCamera.pitch) * d;
    const float skyX = eyeX - 2.f * std::sin(finalCamera.yaw), skyY = eyeY + 24.f,
                skyZ = eyeZ - 2.f * std::cos(finalCamera.yaw);
    WorldCamera c = finalCamera;
    c.x = skyX + (finalCamera.x - skyX) * u;
    c.y = skyY + (finalCamera.y - skyY) * u;
    c.z = skyZ + (finalCamera.z - skyZ) * u;
    const float horizontal = std::hypot(eyeX - c.x, eyeZ - c.z);
    c.pitch = std::atan2(eyeY - c.y, horizontal);
    c.distance = std::hypot(horizontal, eyeY - c.y);
    return c;
}

// Tick only when preparing a drawable world frame, independently of the session clock.
struct WorldReveal {
    float duration = 0, age = 0;
    bool started = false;
    void start(bool reduced) {
        duration = reduced ? .12f : 1.4f;
        age = 0;
        started = false;
    }
    bool moving() const { return age < duration; }
    void finish() {
        age = duration;
        started = true;
    }
    void tick(float dt) {
        if (started && moving())
            age = std::min(duration, age + std::max(dt, 0.f));
        started = true;
    }
    float gardenOpacity() const {
        if (!moving())
            return 0.f;
        const float t = std::clamp(age / std::min(.18f, duration * .5f), 0.f, 1.f);
        return 1.f - t * t * (3.f - 2.f * t);
    }
    float progress() const { return moving() ? age / duration : 1.f; }
};
