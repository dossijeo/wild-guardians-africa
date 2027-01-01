#pragma once
#include "guide-flight.h"
#include <cstdint>
#include <optional>

namespace wild::render {
// One visual lifetime spans narration, the highlighted button and the flight
// down to the farm. Keep the last pose briefly during a magical departure.
// No tutorial acknowledgments, input or camera changes are delayed by this.
struct GuidePresence {
    std::uint64_t ticket = 0;
    float x=0, y=0, size=0;
    GuideMenuPose pose;
    std::optional<GuideFlight> field;
    float arrival=0, departure=0;

    template<class Rect>
    Rect portrait(int w,int h) const {
        const float side=std::min({size*h,float(w),float(h)});
        return {std::clamp(x*w,0.f,w-side),std::clamp(y*h,0.f,h-side),side,side};
    }
    template<class Rect>
    void draw(std::uint64_t reading, Rect &r, std::optional<GuideFlight> &flight,
              GuideMenuPose &menu, bool continuous, bool reduced, int w, int h, float dt) {
        if (w<=0 || h<=0) { *this={}; return; }
        const bool changed = field ? !flight : size>0 &&
            (flight ? !continuous : r.w<=0 || (reading && ticket!=reading));
        const float step=std::isfinite(dt) ? std::clamp(dt,0.f,.1f) : 0.f;
        if (changed) {
            departure+=step;
            if (!reduced && departure<.35f) {
                r=portrait<Rect>(w,h);
                flight=field;
                menu=pose;
                menu.magic=1.5f+2.f*departure;
                return;
            }
            *this={};
        }
        if (!flight && r.w<=0) return;
        departure=0;
        if (reading) ticket=reading;
        arrival=reduced ? .4f : std::min(.4f,arrival+step);
        menu.magic=arrival<.4f ? .16f+arrival : 1.f;
        x=r.x/w; y=r.y/h; size=flight ? 0.f : r.w/h;
        pose=menu;
        field=flight;
    }
};
} // namespace wild::render
