#pragma once
#include "guardian-gesture-clock.h"
#include "defense-effects.h"
#include <array>

namespace wild::guardian {
struct RitualPoint { float x,y,z; };
inline float easeRitual(float v) {
    const float t=std::clamp(v,0.f,1.f);
    return t*t*(3-2*t);
}
// Same 8x2 curved leaf as createVfxGeometries().leaf. The existing
// double-sided defense pass takes the triangles in one upload.
inline const std::array<RitualPoint,27> &leafShape() {
    static const auto shape=[] {
        std::array<RitualPoint,27> s{};
        for (int i=0;i<=8;++i) {
            const float t=i/8.f,curve=std::max(0.f,std::sin(3.14159265f*t));
            const float width=.25f*std::pow(curve,.8f);
            for (int side=-1;side<=1;++side)
                s[i*3+side+1]={side*width,t-.5f,(side==0?.265f:.22f)*curve};
        }
        return s;
    }();
    return shape;
}
inline void ritualLeaves(std::vector<DefenseVertex> &out,const WorldActor &a,const WorldEffect &cast,
                         const std::array<RitualPoint,2> &hands) {
    constexpr float pi=3.14159265f;
    const float age=cast.age;
    if (cast.reducedMotion || !(age>.3f && age<2.45f)) return;
    const float alpha=easeRitual((age-.3f)/.2f)*(1-easeRitual((age-2.1f)/.35f));
    const auto &shape=leafShape();
    for (int i=0;i<48;++i) {
        const float t=(age-.32f-i/48.f*.65f)/1.18f;
        if (!(t>0 && t<1)) continue;
        const float u=easeRitual(t),orbit=easeRitual(t/.3f),arc=std::sin(pi*u);
        const float theta=i*2.39996f+t*4*pi,ct=std::cos(theta),st=std::sin(theta);
        const float wave=std::sin(pi*t),r=cast.radius*wave,scale=(.2f+.075f*(i%3))*wave;
        const auto &h=hands[i%2];
        const float px=h.x+(a.x+(cast.toX-a.x)*u+a.ritualX*arc+ct*r-h.x)*orbit;
        const float py=h.y+(a.y+(cast.toY-a.y)*u+a.ritualY*arc-h.y)*orbit;
        const float pz=h.z+(a.z+(cast.toZ-a.z)*u+a.ritualZ*arc+st*r-h.z)*orbit;
        const float sx=std::sin(t*5+i),cx=std::cos(t*5+i),sz=std::sin(t*3),cz=std::cos(t*3);
        std::array<DefenseVertex,27> leaf;
        for (size_t j=0;j<shape.size();++j) {
            const auto v=shape[j];
            // Three's XYZ Euler transform, applied to centred leaf vertices.
            const float x=cz*v.x-sz*v.y,y=sz*v.x+cz*v.y,z=-st*x+ct*v.z;
            leaf[j]={px+scale*(ct*x+st*v.z),py+scale*(cx*y-sx*z),pz+scale*(sx*y+cx*z),
                     .22f,1.f,.82f,alpha};
        }
        for (int k=0;k<8;++k) for (int j:{k*3,k*3+1})
            for (int dx:{0,3,4,0,4,1}) out.push_back(leaf[j+dx]);
    }
}
} // namespace wild::guardian
