#pragma once
#include "world-frame.h"
#include "world-scene.h"
#include <algorithm>
#include <cmath>

namespace wild::render {
// An event is a snapshot, not a tracking camera. A held input, tutorial or
// deliberate orbit consumes the notification without a delayed takeover.
struct EventFrame {
    WorldCamera from{}, to{};
    float age = 1;
    bool armed = false, manual = false, raid = false;
    bool moving() const { return age < 1; }
    void cancel() { age = 1; }
    void interrupt() { cancel(); manual = true; }
    bool notify(bool active, bool targets, bool blocked) {
        if (!active) {
            if (raid) cancel();
            armed = true;
        }
        if (!active || !armed || !targets) return false;
        armed = false;
        return !blocked && !manual && !moving();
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
