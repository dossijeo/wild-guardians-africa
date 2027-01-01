#pragma once
#include "spatial-site.h"
#include <algorithm>
#include <stdexcept>

namespace wild::spatial {
// Input represents the physical width of a placed barrier, including the
// extra width of a gate. A collapsing piece still occupies space but is
// no longer an anchor for new walls. Omit ruins entirely.
struct BarrierSpan {
    Point at;
    double angle, width;
    bool anchor=true;

    Point end(double side) const {
        return {at[0]+side*std::cos(angle)*width*.5,at[1]+side*std::sin(angle)*width*.5};
    }
    Polygon hull(double depth) const {
        const auto a=end(-1),b=end(1);
        const double dx=-depth*std::sin(angle),dz=depth*std::cos(angle);
        return {{a[0]-dx,a[1]-dz},{b[0]-dx,b[1]-dz},{b[0]+dx,b[1]+dz},{a[0]+dx,a[1]+dz}};
    }

    // Find the first point on a swept path that touches this expanded
    // rectangle. Return a point on the same path with room for a strike.
    bool intercept(Point from,Point to,double radius,double depth,double reach,double &fraction) const {
        const double c=std::cos(angle),s=std::sin(angle);
        const double x=from[0]-at[0],z=from[1]-at[1],dx=to[0]-from[0],dz=to[1]-from[1];
        const double length=std::hypot(dx,dz);
        if (!(length>0)) return false;
        double enter=0,exit=1;
        auto slab=[&](double p,double d,double r) {
            if (std::abs(d)<1e-12) return std::abs(p)<r;
            const double a=(-r-p)/d,b=(r-p)/d;
            enter=std::max(enter,std::min(a,b));
            exit=std::min(exit,std::max(a,b));
            return exit>enter;
        };
        if (!slab(c*x+s*z,c*dx+s*dz,width*.5+radius) || !slab(-s*x+c*z,-s*dx+c*dz,depth+radius))
            return false;
        fraction=std::max(0.,enter-reach/length);
        return true;
    }
    bool covers(Point p,double depth,double clearance) const {
        const auto dx=p[0]-at[0],dz=p[1]-at[1];
        const double c=std::cos(angle),s=std::sin(angle);
        return std::abs(dx*c+dz*s)<width*.5+clearance && std::abs(dz*c-dx*s)<depth+clearance;
    }
};

// A drag is a single straight span. Resolve both ends against the same
// immutable world before clipping duplicates or applying any budget.
inline std::vector<BarrierSpan> barrierStroke(Point start,Point end,double unit,
                                             const std::vector<BarrierSpan> &existing, bool atomic=false) {
    auto snap=[&](Point p) {
        if (!std::isfinite(p[0]) || !std::isfinite(p[1])) throw std::invalid_argument("Invalid barrier point");
        Point nearest=p;
        double best=.95;
        for (const auto &span:existing) if (span.anchor) for (int side:{-1,1}) {
            const auto q=span.end(side);
            const auto d=std::hypot(q[0]-p[0],q[1]-p[1]);
            if (d<best) { best=d; nearest=q; }
        }
        return nearest;
    };
    start=snap(start);
    end=snap(end);
    const auto length=std::hypot(end[0]-start[0],end[1]-start[1]);
    if (!std::isfinite(length) || !std::isfinite(unit) || unit<=0)
        throw std::invalid_argument("Invalid barrier span");
    if (length<.15) return {};
    const int count=int(std::clamp(std::ceil(length/unit),1.,350.));
    const auto step=length/count;
    std::vector<BarrierSpan> spans;
    spans.reserve(count);
    Point a=start;
    for (int i=1;i<=count;++i) {
        const double f=std::min(1.,i*step/length);
        const Point b={start[0]*(1-f)+end[0]*f,start[1]*(1-f)+end[1]*f};
        const double width=std::hypot(b[0]-a[0],b[1]-a[1]);
        const BarrierSpan slot{{(a[0]+b[0])*.5,(a[1]+b[1])*.5},std::atan2(b[1]-a[1],b[0]-a[0]),width};
        a=b;
        if (width<.06) continue;
        const auto duplicate=[&](const BarrierSpan &s) {
            return std::hypot(slot.at[0]-s.at[0],slot.at[1]-s.at[1])<.35 &&
                std::abs(std::sin(slot.angle-s.angle))<.18;
        };
        if (std::none_of(existing.begin(),existing.end(),duplicate)) spans.push_back(slot);
        else if (atomic) return {};
    }
    return spans;
}
} // namespace wild::spatial
