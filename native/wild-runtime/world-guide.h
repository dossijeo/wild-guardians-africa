#pragma once
#include "guide-flight.h"
#include "guide-presence.h"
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
    template<class Chunks, class Items>
    void clearSight(const WorldCamera &cam, float ground, const CameraObstacles &catalog,
                    unsigned biome, const Chunks &chunks, const Items &items,
                    int width=1280, int height=720, GuideInset hud={}) {
        if (!framing || !std::isfinite(ground) || !(cam.distance > 0)) return;
        const float sx=std::sin(cam.yaw), sz=std::cos(cam.yaw);
        struct Ray {
            float x,z,y,dx,dz,reach,slope,ceiling;
        };
        const Ray marker{0,0,0,sx,sz,cam.distance*std::cos(initialPitch+lift),
                         std::tan(initialPitch+lift),1.37f};
        auto clear=[&](const Ray &ray,const auto &p,const CameraObstacles::Box &box,float stretch,
                       const CameraObstacles::Building *roof) {
            if (!(p.scale>0 && stretch>0 && box.top>0)) return;
            const float reach=ray.reach, slope=ray.slope;
            const float top=p.y+box.top*p.scale-ground-ray.y;
            const float x=p.x-destX-ray.x, z=p.z-destZ-ray.z;
            const float limit=reach+(box.x*stretch+box.z)*p.scale;
            if (!(top>0) || std::abs(x)>limit || std::abs(z)>limit) return;
            const float c=std::cos(p.yaw), s=std::sin(p.yaw);
            float enter=0, leave=reach;
            auto slab=[&](float center,float dir,float half) {
                if (std::abs(dir)<1.e-6f) return std::abs(center)<=half;
                const float a=(center-half)/dir, b=(center+half)/dir;
                enter=std::max(enter,std::min(a,b));
                leave=std::min(leave,std::max(a,b));
                return enter<leave;
            };
            const float dx=x*c-z*s, dz=x*s+z*c, ux=ray.dx*c-ray.dz*s, uz=ray.dx*s+ray.dz*c;
            if (!slab(dx,ux,box.x*p.scale*stretch) || !slab(dz,uz,box.z*p.scale) || !(enter>0)) return;
            if (roof) {
                if (enter*slope>=top) return;
                // Minimise height + absolute local offset on the ray. Its
                // minimum lies at an endpoint or where the offset is zero.
                auto above=[&](float center,float dir,float scale,float bound) {
                    const float t=std::abs(dir)<1.e-6f ? enter : std::clamp(center/dir,enter,leave);
                    auto height=[&](float u){return u*slope+std::abs(center-u*dir)/scale;};
                    return std::min(height(enter),height(t))>p.y+bound*p.scale-ground-ray.y;
                };
                if (above(dx,ux,stretch,roof->roofX) || above(dz,uz,1.f,roof->roofZ)) return;
            }
            // Either see over the top, or shorten the horizontal projection
            // until the eye is on the marker side of the obstruction.
            const float edge=std::max(.01f,enter-.8f);
            const float pitch=std::min({ray.ceiling,std::atan2(top+.45f+ray.y*edge/reach,edge),
                                        std::acos(std::min(1.f,edge/cam.distance))});
            lift=std::max(lift,pitch-initialPitch);
        };
        if (biome==4)
            for (const auto &chunk : chunks) for (const auto &p : chunk.props)
                if (p.slot>=2 && p.slot<=4) clear(marker,p,catalog.props[p.slot],1.f,nullptr);
        auto buildings=[&](const Ray &ray) {
            for (const auto &p : items) {
                if (p.mesh.empty() || (p.mesh[0]!='u' && p.mesh[0]!='h')) continue;
                const auto it=catalog.buildings.find(p.mesh);
                if (it!=catalog.buildings.end()) clear(ray,p,it->second,p.scaleX,&it->second);
            }
        };
        buildings(marker);
        // Estimate the final portrait size on level ground. Check the
        // offset guide even when zoomed in, without a switch at 16 m.
        const float angle=initialPitch+lift;
        if (angle<1.37f && !catalog.buildings.empty()) {
            const float cp=std::cos(angle), sp=std::sin(angle);
            const float tanY=std::tan(worldHalfFov), tanX=tanY*std::max(1,width)/std::max(1,height);
            const float fit=guideFit(cam.distance*tanY,cam.distance*tanX,cp,sp,tanX,tanY,cam.distance,hud);
            const float reach=cam.distance*cp, y=guideLift*fit;
            const float gap=guideSide(fit,cam.distance,sp,tanX,hud);
            const float x=-gap*sz, z=gap*sx;
            // A nearby eave occupies more of the frame. Allow up to
            // another ten degrees at close range, fading out by 20 m.
            const float extra=std::clamp((20.f-cam.distance)*.25f,0.f,1.f);
            buildings({x,z,y,sx-x/reach,sz-z/reach,reach,sp/cp-y/reach,
                       std::min(1.37f,angle+.5f*(1.f+extra)*worldHalfFov)});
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
    std::optional<bool> opposite;

    float seconds() const { return reduced ? 0.f : elapsed; }

    // No terrain target or camera ownership while the narrator names a tool.
    int menuTool = 0;
    float menuTime = 0;
    GuideMenuPose menuPose;
    GuidePresence presence;
    bool fromMenu = false;
    GuidePresence launch;
    template<class Layout, class Actions>
    auto menu(const Layout &layout, const Actions &hud, int width, int height, float dt, int waiting = 0) {
        auto r = layout.portrait();
        if (!layout.reading && waiting && waiting==menuTool && !sequence && presence.size>0) {
            menuPose=presence.pose;
            return presence.portrait<decltype(r)>(width,height);
        }
        if (menuTool != layout.menuTool) menuTime = 0;
        if (presence.ticket && presence.ticket!=layout.ticket) menuTime = 0;
        menuTool = layout.menuTool;
        menuPose = {};
        if (!menuTool || !layout.reading || r.w <= 0 || hud.width <= 0 || hud.height <= 0) return r;
        const auto button = hud.rect(Actions::guidedAction(menuTool));
        const float x = button.x * width / hud.width;
        const float y = (button.y + button.h * .5f) * height / hud.height;
        // The portrait shader maps 1.12 model units across the viewport.
        const float side = std::min({r.w, height * .37f, width * .30f});
        const float left = std::clamp(x - .78f * side, 0.f, width - side);
        const float top = std::clamp(y - .54f * side, 0.f, height - side);
        menuTime = reduced ? 2.f : std::min(2.f,menuTime + (std::isfinite(dt) ? std::clamp(dt,0.f,.1f) : 0.f));
        auto ease = [](float t) {
            t = std::clamp(t,0.f,1.f);
            return t*t*(3-2*t);
        };
        // A quadratic arc in camera space. Unproject both endpoints at
        // their own depth, then project the root and apparent size together.
        const float t = ease((menuTime - .30f) / 1.40f);
        const float a = (1-t)*(1-t), b = 2*t*(1-t), c = t*t;
        const float z0 = side / r.w, midZ = 1.95f;
        const float depth = a*z0 + b*midZ + c;
        const float cx = width*.5f, cy = height*.5f;
        const float px = a*z0*(r.x+r.w*.5f-cx) + c*(left+side*.5f-cx);
        const float py = a*z0*(r.y+r.h*.5f-cy) - b*height*.61f + c*(top+side*.5f-cy);
        r.w = r.h = side/depth;
        r.x = std::clamp(cx + px/depth - r.w*.5f,0.f,std::max(0.f,width-r.w));
        r.y = std::clamp(cy + py/depth - r.h*.5f,0.f,std::max(0.f,height-r.h));
        // Turn away before climbing, bank through the apex, then face
        // the player again before extending the hand.
        menuPose.yaw = 2.45f*ease((menuTime-.18f)/.46f) * (1-ease((menuTime-.64f)/.99f));
        menuPose.bank = .36f*std::sin(6.2831853f*t)*4*t*(1-t);
        menuPose.reach = ease((menuTime - 1.39f) / .43f);
        return r;
    }

    // Hiding the HUD suspends the current target. Losing it ends this trip.
    bool update(std::uint64_t target, bool hidden, float dt, bool reduceMotion = false) {
        if (!target || target != sequence) opposite.reset();
        if (!target || target != sequence || reduceMotion) offset.reset();
        // Once the guide has appeared at full reach, a preference change
        // must not replay takeoff or pull the arm back on this same trip.
        reduced = reduceMotion || (reduced && target && target == sequence);
        dt = std::isfinite(dt) ? std::clamp(dt, 0.f, .1f) : 0.f;
        elapsed += dt;
        if (!target) { sequence = 0; age = 0; fromMenu = false; return false; }
        if (hidden) return false;
        const bool start = sequence != target;
        if (start) {
            sequence = target;
            age = 0;
            fromMenu = menuTool && presence.size>0;
            if (fromMenu) launch = presence;
        }
        age += std::clamp(dt, 0.f, .06f) * (fromMenu ? .63f : 1.f);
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
                               bool reduceMotion, bool instant=false) {
        const bool hidden = display.hidden();
        const bool start = update(goal ? goal->sequence : 0, hidden, dt, reduceMotion);
        if (!goal || !goal->sequence || hidden) return {};
        if (instant) { fromMenu=false; age=1.f; }
        return Cue{start, float(goal->x), float(goal->y), float(goal->z), display.width, display.height};
    }
    template<class Rect, class Height>
    std::optional<GuideFlight> flight(const std::optional<Cue> &cue, const WorldCamera &cam,
                                     const Rect &origin, Height ground, const CameraFocus *focus = nullptr,
                                     GuideInset hud = {}) {
        if (!cue) return {};
        const auto start = fromMenu ? launch.portrait<Rect>(cue->width,cue->height) : origin;
        // A resize can change the panel layout while a hand is already
        // extended. Keep the chosen side until the marker changes.
        if (hud.rail>0) {
            if (!opposite) opposite=hud.opposite;
            hud.opposite=*opposite;
        }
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
                                      start, age, seconds(), reduced, ground, weight, hud);
            result.targetX = cue->x;
            result.targetY = cue->y;
            result.targetZ = cue->z;
            return result;
        }
        return guideFlight(cue->x, cue->y, cue->z, cam, cue->width, cue->height,
                           start, age, seconds(), reduced, ground, 0.f, hud);
    }
    template<class Target, class Rect, class Height>
    GuideFlight pose(const Target &target, const WorldCamera &cam, int w, int h, const Rect &origin,
                     Height ground) const {
        return guideFlight(float(target.x), float(target.y), float(target.z), cam, w, h, origin,
                           age, seconds(), reduced, ground);
    }
    void marker(std::vector<WorldEffect> &out, const GuideFlight &flight, const WorldCamera &cam,
                int w, int h, float ground) const {
        if (!presence.departure && projectGuide(flight.targetX, ground, flight.targetZ, cam, w, h))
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
