#pragma once
#include "world-frame.h"
#include "world-camera.h"
#include <algorithm>
#include <cmath>

namespace wild::render {
struct RaidRail {
    float x,y,bottom;
    template<class Actions> explicit RaidRail(const Actions &actions) {
        const auto first=actions.rect(17), last=actions.rect(21);
        const float w=float(std::max(1,actions.width)), h=float(std::max(1,actions.height));
        const float pad=std::min(w,h)*.04f;
        x=2*(first.x-pad)/w-1;
        y=1-2*(first.y-pad)/h;
        bottom=1-2*(last.y+last.h+pad)/h;
    }
};
// An event is a snapshot, not a tracking camera. A held input, tutorial or
// deliberate orbit consumes the notification without a delayed takeover.
struct EventFrame {
    WorldCamera from{}, to{};
    float age = 1;
    bool armed = false, manual = false, raid = false;
    bool moving() const { return age < 1; }
    void cancel() { age = 1; raid = false; }
    // A held pointer can stop a moving alert. A settled view must survive
    // until release so a second explicit request can reveal another flank.
    void hold() { if (moving()) cancel(); }
    void interrupt() { cancel(); manual = true; }
    int lastWave = -1;
    template<class Hud>
    bool notify(const Hud &live, const WorldCamera &cam, int w, int h, bool blocked) {
        if (!live.raid) {
            if (raid) cancel();
            lastWave = -1;
            armed = true;
            return false;
        }
        // Only a published wave change may renew the alert. Loading a save,
        // reordering a pack or losing one target is not a new wave.
        const bool changed = lastWave >= 0 && live.raidWave > lastWave;
        lastWave = live.raidWave;
        if (live.beasts.empty()) return false;
        const bool first = armed;
        armed = false;
        if (blocked || manual || moving()) return false;
        if (first) return true;
        if (!changed) return false;
        WorldScene scene{};
        float vp[16];
        if (!worldView(cam.x,cam.y,cam.z,cam.yaw,cam.pitch,cam.distance,w,h,scene,vp)) return false;
        bool eligible = false;
        for (const auto &b : live.beasts) {
            if (!b.eligible) continue;
            eligible = true;
            float x, y;
            if (worldNdc(vp,b.x,b.y+1.1f,b.z,x,y) && std::abs(x)<.76f && std::abs(y)<.70f)
                return false;
        }
        return eligible;
    }
    void advance(WorldCamera &cam, float dt, bool reduced) {
        if (!moving()) return;
        age = reduced ? 1.f : std::min(1.f, age + std::clamp(dt, 0.f, .1f) / .6f);
        const float u = age*age*(3.f-2.f*age);
        auto mix = [u](float a,float b) { return u == 1 ? b : a+(b-a)*u; };
        cam.x = mix(from.x,to.x);
        cam.z = mix(from.z,to.z);
        cam.distance = mix(from.distance,to.distance);
        cam.pitch = mix(from.pitch,to.pitch);
    }
    // Fit a cylinder including its near side. Leave room above the subject
    // for the clock and below it for the action strip, even in portrait.
    void begin(const WorldCamera &cam, float x, float z, int w, int h,
               float radius, float top, bool threat) {
        from = to = cam;
        to.x = x;
        to.z = z;
        to.pitch = std::max(.48f,cam.pitch);
        const float c = std::cos(to.pitch), s = std::sin(to.pitch);
        const float tanV = std::tan(worldHalfFov);
        const float tanH = tanV * std::max(1,w) / std::max(1,h);
        const float margin = std::max(radius/(tanH*.76f),(top*c+radius*s)/(tanV*.70f));
        to.distance = std::clamp(std::max(cam.distance,margin+radius*c+top*s),4.f,65.f);
        raid = threat;
        age = 0;
    }
    template<class Target, class Targets, class Prepare, class Present>
    bool overview(const WorldCamera &cam, const Target *lead, const Targets &pack,
                           int w, int h, RaidRail rail, Prepare prepare, Present present) {
        if (!raid || moving() || !lead->eligible || cam.x != to.x || cam.z != to.z ||
            cam.distance != to.distance || cam.pitch != to.pitch || cam.yaw != to.yaw) return false;
        const float c=std::cos(cam.yaw), s=std::sin(cam.yaw);
        const float tanV=std::tan(worldHalfFov), tanH=tanV*std::max(1,w)/std::max(1,h);
        auto fits = [&](WorldCamera view, float mx, float my, float &shift) {
            WorldScene scene{};
            float vp[16];
            if (!worldView(view.x,view.y,view.z,view.yaw,view.pitch,view.distance,w,h,scene,vp))
                return false;
            shift=0;
            for (const auto &b : pack) {
                if (!b.eligible) continue;
                float x,y;
                if (!worldNdc(vp,b.x,b.y+1.1f,b.z,x,y) || std::abs(x)>=mx || std::abs(y)>=my)
                    return false;
                if (x>=rail.x && y<=rail.y && y>=rail.bottom) {
                    const float depth=vp[3]*b.x+vp[7]*(b.y+1.1f)+vp[11]*b.z+vp[15];
                    shift=std::max(shift,(x-rail.x+.029f)*depth*tanH);
                }
            }
            return true;
        };
        auto current = cam;
        present(current);
        float shift=0;
        if (fits(current,1.f,1.f,shift) && !shift) return false;
        // Move only the focus. Recheck terrain, solids and the opposite
        // edge before accepting the offset. Retain the first complete view
        // when there is no way to clear the controls within the zoom limit.
        EventFrame fallback;
        bool saved=false;
        auto accept = [&](EventFrame candidate) {
            for (int pass=0;pass<2;++pass) {
                auto view=candidate.to;
                if (!prepare(view) || !fits(view,.76f,.70f,shift)) return false;
                present(view);
                if (!fits(view,.76f,.70f,shift)) return false;
                candidate.armed=false;
                if (!shift) { *this=candidate; return true; }
                if (!saved) { fallback=candidate; saved=true; }
                candidate.to.x+=c*shift;
                candidate.to.z-=s*shift;
            }
            return false;
        };
        for (const auto &b : pack) {
            if (!b.eligible || &b == lead) continue;
            EventFrame trial = *this;
            trial.alert(cam,b,pack,w,h);
            if (accept(trial)) return true;
        }
        // Neither flank is a useful centre. Measure the group along the
        // camera's right/forward axes and try a common view between them.
        float left=0, right=0, nearZ=0, farZ=0;
        for (const auto &b : pack) if (b.eligible) {
            const float dx=b.x-lead->x, dz=b.z-lead->z;
            const float x=dx*c-dz*s, z=dx*s+dz*c;
            left=std::min(left,x); right=std::max(right,x);
            nearZ=std::min(nearZ,z); farZ=std::max(farZ,z);
        }
        const float x=(left+right)*.5f, z=(nearZ+farZ)*.5f;
        EventFrame trial = *this;
        trial.begin(cam,lead->x+c*x+s*z,lead->z-s*x+c*z,w,h,0,0,true);
        const float reach=std::max((right-left)/(.76f*tanH),(farZ-nearZ)*std::sin(trial.to.pitch)/(.70f*tanV))*.5f;
        trial.to.distance=std::min(65.f,std::max(reach,cam.distance));
        for (;;) {
            if (accept(trial)) return true;
            if (trial.to.distance>=65.f) {
                if (saved) {
                    // A long diagonal pack may need a nearer
                    // focus to open room along the left edge.
                    const float offset=std::min(farZ-nearZ,trial.to.distance*.22f);
                    trial.to.x+=s*offset;
                    trial.to.z+=c*offset;
                    if (offset>0 && accept(trial)) return true;
                    *this=fallback;
                }
                return saved;
            }
            trial.to.distance=std::min(65.f,trial.to.distance+4.f);
        }
    }
    template<class Target, class Targets>
    void alert(const WorldCamera &cam, const Target &lead, const Targets &pack, int w, int h) {
        float radius = 2.4f, top = 2.8f;
        for (const auto &b : pack) {
            const float dx = b.x-lead.x, dz = b.z-lead.z;
            if (dx*dx+dz*dz > 25.f || (!b.eligible && lead.eligible)) continue;
            radius = std::max(radius,std::hypot(dx,dz)+std::clamp(2*b.radius,1.8f,3.2f));
            top = std::max(top,2.8f+std::abs(b.y-lead.y));
        }
        begin(cam,lead.x,lead.z,w,h,radius,top,true);
        armed = false;
    }
};
}
