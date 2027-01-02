#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <iterator>
#include <cstdint>
#include <string_view>

namespace wild::swim {
struct Vec { float x,y,z; };
struct Packed { std::int16_t x,y,z,w; };
struct Stroke { Vec hip; Packed channels[20]; };
struct Joint { Vec pivot; int parent,channel; Packed correction; };
struct Rig { std::string_view model; const Joint *joints; std::size_t count; float scale,depth; };
#include "swim-data.inc"

inline Vec operator+(Vec a,Vec b){return {a.x+b.x,a.y+b.y,a.z+b.z};}
inline Vec operator-(Vec a,Vec b){return {a.x-b.x,a.y-b.y,a.z-b.z};}
inline Vec operator*(Vec v,float s){return {v.x*s,v.y*s,v.z*s};}
inline Vec cross(Vec a,Vec b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
struct Q { Vec v; float w; };
inline Q unit(Q a) {
    const auto v=a.v;
    const float s=1/std::sqrt(std::max(1e-12f,a.w*a.w+v.x*v.x+v.y*v.y+v.z*v.z));
    return {v*s,a.w*s};
}
inline Q read(Packed p){return {{p.x/32767.f,p.y/32767.f,p.z/32767.f},p.w/32767.f};}
inline Q operator*(Q a,Q b){
    return {a.v*b.w+b.v*a.w+cross(a.v,b.v),a.w*b.w-a.v.x*b.v.x-a.v.y*b.v.y-a.v.z*b.v.z};
}
inline Q inverse(Q q){return {q.v*(-1),q.w};}
inline Q mix(Q a,Q b,float t) {
    const float k=a.w*b.w+a.v.x*b.v.x+a.v.y*b.v.y+a.v.z*b.v.z<0?-t:t;
    return unit({a.v*(1-t)+b.v*k,a.w*(1-t)+b.w*k});
}
inline Vec rotate(Q q,Vec v){return v+cross(q.v,v*q.w+cross(q.v,v))*2;}
inline Q rotation(const float *m){
    if(m[0]+m[5]+m[10]>0)return unit({{m[6]-m[9],m[8]-m[2],m[1]-m[4]},1+m[0]+m[5]+m[10]});
    if(m[0]>m[5]&&m[0]>m[10])return unit({{1+m[0]-m[5]-m[10],m[1]+m[4],m[2]+m[8]},m[6]-m[9]});
    if(m[5]>m[10])return unit({{m[1]+m[4],1+m[5]-m[0]-m[10],m[6]+m[9]},m[8]-m[2]});
    return unit({{m[2]+m[8],m[6]+m[9],1+m[10]-m[0]-m[5]},m[1]-m[4]});
}
inline Vec point(const float *m,Vec p){
    return {m[0]*p.x+m[4]*p.y+m[8]*p.z+m[12],m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13],
            m[2]*p.x+m[6]*p.y+m[10]*p.z+m[14]};
}
inline void skin(float *m,Q q,Vec pivot,Vec goal) {
    const Vec cols[]={rotate(q,{1,0,0}),rotate(q,{0,1,0}),rotate(q,{0,0,1}),goal-rotate(q,pivot)};
    for(int c=0;c<4;++c){m[4*c]=cols[c].x;m[4*c+1]=cols[c].y;m[4*c+2]=cols[c].z;m[4*c+3]=float(c==3);}
}

inline float weight(float depth,float threshold) {
    const float t=std::clamp((depth/threshold-.37f)/.63f,0.f,1.f);
    return t*t*(3-2*t);
}

// Bind pivots and stroke rotations are absolute. Reconstruct the chain from
// parent-relative offsets so a partially immersed arm never shrinks to zero.
inline void pose(const Rig &rig,float *bones,float seconds,float yaw,float surface,float depth,
                 bool carrying,float crateBase,const float *walk) {
    const float w=weight(depth,rig.depth);
    if(w<=0)return;
    const float frame=std::fmod(std::max(0.f,seconds)*30,std::size(stroke));
    const auto key=std::size_t(frame);
    const auto &a=stroke[key],&b=stroke[(key+1)%std::size(stroke)];
    const float f=frame-float(key);
    const Q heading={{0,std::sin(.5f*yaw),0},std::cos(.5f*yaw)};
    struct Bone { Vec original,offset,target; Q from,to,result,neutral; };
    std::array<Bone,96> chain;
    const float bob=(a.hip.y*(1-f)+b.hip.y*f)*rig.scale;
    float head=0;
    for(std::size_t i=0;i<rig.count;++i){
        auto &r=chain[i];
        const auto &j=rig.joints[i];
        const auto *m=bones+16*i;
        r.original=point(m,j.pivot);
        r.from=rotation(m);
        const int c=j.channel;
        if(c<0) {
            r.to=chain[j.parent].to;
            r.neutral=chain[j.parent].neutral;
        } else {
            r.neutral=unit(heading*read(j.correction));
            r.to=unit(heading*mix(read(a.channels[c]),read(b.channels[c]),f)*read(j.correction));
        }
        // A paw can cross 180 degrees relative to a stroke mid-stride.
        // Fade out the stride and fade in the pull around stable references,
        // keeping the path between them independent of either clip's phase.
        if(walk && w<1) {
            const Q stride=heading*rotation(walk+16*i);
            const Q identity={{0,0,0},1};
            r.result=unit(mix(identity,r.to*inverse(r.neutral),w)*mix(stride,r.neutral,w)*
                          mix(inverse(stride)*r.from,identity,w));
        } else r.result=mix(r.from,r.to,w);
        if(carrying&&i<18)r.result=r.from;
        if(!i){r.target={0,0,0};continue;}
        const auto &parent=chain[j.parent];
        const auto rest=j.pivot-rig.joints[j.parent].pivot;
        r.target=parent.target+rotate(parent.to,rest);
        const Q inv={parent.from.v*(-1),parent.from.w};
        r.offset=rotate(inv,r.original-parent.original)*(1-w)+rest*w;
        if(c==5) head=r.target.y;
    }
    const Vec hip=rotate(heading,{0,surface+(.09f*rig.scale)+bob-head,-.12f*rig.scale});
    const float lift=w*std::max(0.f,surface+.05f-crateBase+bob);
    for(std::size_t i=0;i<rig.count;++i){
        const auto &j=rig.joints[i];
        auto &r=chain[i];
        if(carrying&&i<18){
            bones[16*i+13]+=lift;
            r.target=r.original+Vec{0,lift,0};
            continue;
        }
        if(!i) r.target=r.original*(1-w)+hip*w;
        else{
            const auto &p=chain[j.parent];
            r.target=p.target+rotate(p.result,r.offset);
        }
        skin(bones+16*i,r.result,j.pivot,r.target);
    }
    // Preserve all nine rigid constraints between both hands and the box.
    if(carrying)for(std::size_t i=rig.count;i<rig.count+9;++i)bones[16*i+13]+=lift;
}
} // namespace wild::swim
