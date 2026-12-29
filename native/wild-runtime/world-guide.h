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
    float sx, sy;
    if (!worldNdc(vp, x, y, z, sx, sy)) return {};
    const float u = (.5f + .5f * sx) * width, v = (.5f - .5f * sy) * height;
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

// A focus has one fixed origin. Hosts with a persistent camera stop sampling
// when it settles; a reconstructed view can sample the same endpoint again.
struct CameraFocus {
    float x = 0, z = 0, destX = 0, destZ = 0, age = focusDuration;

    // At minimum zoom the eye's terrain clearance can hide even a centred
    // ground marker below the image. Only guide trips correct this low orbit.
    bool framing = false;
    float initialPitch = 0, lift = 0;
    void start(const WorldCamera &cam, float tx, float tz, bool reduced, bool guide = false) {
        framing = guide;
        initialPitch = cam.pitch;
        lift = guide ? std::max(0.f, std::asin(std::clamp(2.f / std::max(4.f, cam.distance) -
                                                    .70f * std::tan(worldHalfFov), 0.f, 1.f)) - cam.pitch) : 0.f;
        x = cam.x;
        z = cam.z;
        destX = tx;
        destZ = tz;
        age = reduced ? focusDuration : 0.f;
    }
    // Plan once, on guide acquisition. Manual input cancels this pitch
    // adjustment along with the pan. Never steer through a target's own box.
    template<class Chunks>
    void clearCanyon(const WorldCamera &cam, float ground, const CameraObstacles &catalog,
                     const Chunks &chunks) {
        if (!framing || !std::isfinite(ground) || !(cam.distance > 0)) return;
        const float sx=std::sin(cam.yaw), sz=std::cos(cam.yaw);
        const float reach=cam.distance*std::cos(initialPitch+lift);
        for (const auto &chunk : chunks) for (const auto &p : chunk.props) {
            if (p.slot<2 || p.slot>4 || !(p.scale>0)) continue;
            const auto &box=catalog.props[p.slot];
            if (!(box.top>0)) continue;
            const float top=p.y+box.top*p.scale-ground;
            const float x=p.x-destX, z=p.z-destZ;
            const float limit=reach+(box.x+box.z)*p.scale;
            if (!(top>0) || std::abs(x)>limit || std::abs(z)>limit) continue;
            const float c=std::cos(p.yaw), s=std::sin(p.yaw);
            float enter=0, leave=reach;
            auto slab=[&](float center,float dir,float half) {
                if (std::abs(dir)<1.e-6f) return std::abs(center)<=half;
                const float a=(center-half)/dir, b=(center+half)/dir;
                enter=std::max(enter,std::min(a,b));
                leave=std::min(leave,std::max(a,b));
                return enter<leave;
            };
            if (!slab(x*c-z*s,sx*c-sz*s,box.x*p.scale) ||
                !slab(x*s+z*c,sx*s+sz*c,box.z*p.scale) || !(enter>0)) continue;
            // Either see over the top, or shorten the horizontal projection
            // until the eye is on the marker side of the obstruction.
            const float edge=std::max(.01f,enter-.8f);
            const float pitch=std::min({1.37f,std::atan2(top+.45f,edge),
                                        std::acos(std::min(1.f,edge/cam.distance))});
            lift=std::max(lift,pitch-initialPitch);
        }
    }
    void advance(WorldCamera &cam, float dt) {
        if (std::isfinite(dt))
            age = std::min(focusDuration, age + std::clamp(dt, 0.f, .1f));
        if (lift > 0) {
            const float t = age / focusDuration;
            cam.pitch = initialPitch + lift * (t*t*(3-2*t));
        }
        if (age == focusDuration) {
            cam.x = destX;
            cam.z = destZ;
        } else {
            focusCamera(cam, x, z, destX, destZ, age);
        }
    }
    bool moving() const { return age < focusDuration; }
    void cancel() { age = focusDuration; framing = false; lift = 0; }
};

struct GuideDisplay {
    int width, height;
    bool revealing, modal, casting, toolActive;

    bool hidden() const {
        return revealing || modal || casting || !toolActive || width < 320 || height < 240;
    }
};

struct GuideTravel {
    std::uint64_t sequence = 0;
    float age = 0;
    // The pose clock runs for the session, even while the portrait is hidden.
    // Only the trajectory and marker restart when a new target is selected.
    float elapsed = 0;
    bool reduced = false;

    // Last automatic offset in world space. Manual input owns the camera
    // immediately, but the guide still needs to finish the same arc.
    struct Offset { float x, y, z, age; };
    std::optional<Offset> offset;

    float seconds() const { return reduced ? 0.f : elapsed; }

    // Hiding the HUD suspends the current target. Losing it ends this trip.
    bool update(std::uint64_t target, bool hidden, float dt, bool reduceMotion = false) {
        if (!target || target != sequence || reduceMotion) offset.reset();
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
    // Decide visibility and focus before camera input. Resolve the pose only
    // afterwards, using the final camera and the same frame's target.
    struct Cue {
        bool started;
        float x, y, z;
        int width, height;
    };
    template<class Target>
    std::optional<Cue> prepare(const std::optional<Target> &goal, GuideDisplay display, float dt,
                               bool reduceMotion) {
        const bool hidden = display.hidden();
        const bool start = update(goal ? goal->sequence : 0, hidden, dt, reduceMotion);
        if (!goal || !goal->sequence || hidden) return {};
        return Cue{start, float(goal->x), float(goal->y), float(goal->z), display.width, display.height};
    }
    template<class Rect, class Height>
    std::optional<GuideFlight> flight(const std::optional<Cue> &cue, const WorldCamera &cam,
                                     const Rect &origin, Height ground, const CameraFocus *focus = nullptr) {
        if (!cue) return {};
        // Project the flight relative to the moving camera. Otherwise the
        // interpolated world position can cross behind the eye during a pan.
        // Keep the real target for the arm and marker throughout the trip.
        if (reduced || age >= .85f) offset.reset();
        const bool automatic = focus && focus->framing && !reduced && age < .85f &&
                               focus->destX == cue->x && focus->destZ == cue->z;
        if (automatic) {
            const float dy = focus->moving() ? ground(cam.x, cam.z) - ground(cue->x, cue->z) : 0.f;
            offset = Offset{cam.x - cue->x, dy, cam.z - cue->z, age};
        }
        if (offset) {
            const float t = std::clamp((age - offset->age) / (.85f - offset->age), 0.f, 1.f);
            const float weight = 1.f - t*t*(3.f - 2.f*t);
            const float x = automatic ? cam.x : cue->x + weight * offset->x;
            const float z = automatic ? cam.z : cue->z + weight * offset->z;
            auto result = guideFlight(x, cue->y + weight * offset->y, z, cam, cue->width, cue->height,
                                      origin, age, seconds(), reduced, ground, weight);
            result.targetX = cue->x;
            result.targetY = cue->y;
            result.targetZ = cue->z;
            return result;
        }
        return pose(*cue, cam, cue->width, cue->height, origin, ground);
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
    const auto count = WorldEffect::fitting(published.size(), scratch.size());
    scratch.insert(scratch.end(), published.begin(), published.begin() + count);
    if (flight && scratch.size() < WorldEffect::limit)
        travel.marker(scratch, *flight, cam, width, height, ground(flight->targetX, flight->targetZ));
    return scratch;
}
} // namespace wild::render
