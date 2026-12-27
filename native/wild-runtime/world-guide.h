#pragma once
#include "guide-flight.h"
#include "world-camera.h"
#include "world-frame.h"
#include <optional>

namespace wild::render {
struct GuideScreenPoint { float x, y; };

inline std::optional<GuideScreenPoint> projectGuide(float x, float y, float z, const WorldCamera &cam,
                                                    int width, int height) {
    WorldScene scene{};
    float vp[16];
    if (!worldView(cam.x, cam.y, cam.z, cam.yaw, cam.pitch, cam.distance, width, height, scene, vp))
        return {};
    auto coord = [&](int row) { return vp[row]*x + vp[4+row]*y + vp[8+row]*z + vp[12+row]; };
    const float w = coord(3);
    if (!(w > .1f && w <= 450.f)) return {};
    const float u = (.5f + .5f * coord(0)/w) * width, v = (.5f - .5f * coord(1)/w) * height;
    if (!(u >= 0 && u < width && v >= 0 && v < height)) return {};
    return GuideScreenPoint{u, v};
}

// Input owns the camera. Both hosts use the same easing and the same ground
// clearance as manual camera motion. A gesture can take over at any time.
inline constexpr float focusDuration = .6f;
inline void focusCamera(WorldCamera &cam, float fromX, float fromZ, float tx, float tz, float age) {
    const float t = std::clamp(age / focusDuration, 0.f, 1.f);
    const float u = t*t*(3-2*t);
    cam.x = fromX + (tx - fromX)*u;
    cam.z = fromZ + (tz - fromZ)*u;
}

struct GuideTravel {
    std::uint64_t sequence = 0;
    float age = 0;
    // The pose clock runs for the session, even while the portrait is hidden.
    // Only the trajectory and marker restart when a new target is selected.
    float elapsed = 0;
    bool reduced = false;

    float seconds() const { return reduced ? 0.f : elapsed; }

    // Hiding the HUD suspends the current target. Losing it ends this trip.
    bool update(std::uint64_t target, bool hidden, float dt, bool reduceMotion = false) {
        reduced = reduceMotion;
        dt = std::isfinite(dt) ? std::clamp(dt, 0.f, .1f) : 0.f;
        elapsed += dt;
        if (!target) { sequence = 0; age = 0; return false; }
        if (hidden) return false;
        const bool start = sequence != target;
        if (start) { sequence = target; age = 0; }
        age += std::clamp(dt, 0.f, .06f);
        return start;
    }
    template<class Target, class Rect, class Height>
    GuideFlight pose(const Target &target, const WorldCamera &cam, int w, int h, const Rect &origin,
                     Height ground) const {
        return guideFlight(float(target.x), float(target.y), float(target.z), cam, w, h, origin,
                           age, seconds(), reduced, ground);
    }
    void marker(std::vector<WorldEffect> &out, const GuideFlight &flight, const WorldCamera &cam,
                int w, int h, float ground) const {
        if (projectGuide(flight.targetX, ground, flight.targetZ, cam, w, h))
            out.push_back({"tutorial", flight.targetX, flight.targetY, flight.targetZ, .36f,
                           reduced ? 0.f : age});
    }
};

// Draw placement first, then confirmed events, then the guide. Keep the
// publication untouched and borrow it directly on frames without overlays.
template<class Controls, class Height>
const std::vector<WorldEffect> &composeEffects(
    std::vector<WorldEffect> &scratch, const std::vector<WorldEffect> &published,
    const Controls *aim, const GuideTravel &travel, const GuideFlight *flight,
    const WorldCamera &cam, int width, int height, Height ground) {
    scratch.clear();
    if (aim) aim->appendPreview(scratch, ground);
    if (scratch.empty() && !flight && published.size() <= WorldEffect::limit)
        return published;
    if (scratch.size() >= WorldEffect::limit) {
        scratch.resize(WorldEffect::limit);
        return scratch;
    }
    const auto count = std::min(published.size(), WorldEffect::limit - scratch.size());
    scratch.insert(scratch.end(), published.begin(), published.begin() + count);
    if (flight && scratch.size() < WorldEffect::limit)
        travel.marker(scratch, *flight, cam, width, height, ground(flight->targetX, flight->targetZ));
    return scratch;
}
} // namespace wild::render
