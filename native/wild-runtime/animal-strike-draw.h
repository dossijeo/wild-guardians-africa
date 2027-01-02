#pragma once
#include "animal-strike.h"
#include "world-frame.h"
#include <algorithm>
#include <cmath>
#include <vector>

namespace wild::strike {
// A deterministic sample of Atelier V4 at the published time. Geometry is
// rebuilt only when EffectMesh changes, sharing the regular depth-tested
// alpha pass on SDL and WebGPU. No secondary contact or damage events.
template<class Terrain,class Vertex>
void draw(const WorldEffect &e, const Terrain &terrain, std::vector<Vertex> &out) {
    const auto *art=find(std::string_view(e.kind).substr(6));
    if (!art || e.age>=e.duration || !std::isfinite(e.strikeYaw)) return;
    constexpr float pi=3.14159265f, tau=2*pi;
    struct V { float x,y,z; };
    const V amber{.92f,.76f,.54f}, ivory{.97f,.89f,.71f}, blue{.5f,.88f,1.f}, dirt{.71f,.53f,.31f};
    const V warning{.94f,.66f,.37f}, flash=e.blocked?blue:ivory;
    const float t=e.age, since=t-float(art->contact);
    const float c=std::cos(e.strikeYaw), s=std::sin(e.strikeYaw);
    auto clamp=[](float x){ return std::clamp(x,0.f,1.f); };
    auto smooth=[&](float a,float b,float x){
        const float u=clamp((x-a)/(b-a));
        return u*u*(3-2*u);
    };
    auto vertex=[&](V p,V color,float alpha,bool ground){
        const float dx=(p.x-art->x)*e.radius, dz=(p.z-art->z)*e.radius;
        const float x=e.x+c*dx+s*dz, z=e.z-s*dx+c*dz;
        const float base=ground?terrain.height(x,z,e.y)+.055f:e.y;
        return Vertex{x,base+p.y*e.radius,z,color.x,color.y,color.z,alpha};
    };
    auto quad=[&](V a,V b,V p,V q,V color,float alpha,bool ground){
        if (alpha<=0) return;
        const auto v0=vertex(a,color,alpha,ground),v1=vertex(b,color,alpha,ground),
                   v2=vertex(p,color,alpha,ground),v3=vertex(q,color,alpha,ground);
        out.insert(out.end(),{v0,v1,v2,v0,v2,v3});
    };
    constexpr V X{1,0,0}, Y{0,1,0}, Z{0,0,1};
    auto band=[&](V p,V u,V v,float r,float w,float begin,float end,V color,float alpha,bool ground=false) {
        if (alpha<=0 || w<=0 || end<=begin) return;
        const int steps=std::clamp(int(5*(end-begin)),6,32);
        auto point=[&](float a,float b,float radius) {
            return V{p.x+radius*(u.x*a+v.x*b),p.y+radius*(u.y*a+v.y*b),p.z+radius*(u.z*a+v.z*b)};
        };
        Vertex lo{},hi{};
        for (int j=0;j<=steps;++j) {
            const float angle=begin+(end-begin)*j/steps, a=std::cos(angle), b=std::sin(angle);
            const auto inner=vertex(point(a,b,r),color,alpha,ground);
            const auto outer=vertex(point(a,b,r+w),color,alpha,ground);
            if (j) out.insert(out.end(),{lo,hi,outer,lo,outer,inner});
            lo=inner;
            hi=outer;
        }
    };
    auto line=[&](float ax,float az,float bx,float bz,float width,float alpha) {
        const float k=width*.5f/std::max(.001f,std::hypot(bx-ax,bz-az)),x=k*(bz-az),z=k*(ax-bx);
        quad({ax-x,.03f,az-z},{ax+x,.03f,az+z},{bx+x,.03f,bz+z},{bx-x,.03f,bz-z},warning,alpha,true);
    };
    auto lane=[&](float progress) {
        if (progress>1 || e.chargeLength<.22f || e.radius<=0) return;
        const float b=art->x-.02f/e.radius, a=art->x-(e.chargeLength-.02f)/e.radius;
        const float w=halfWidth(e.chargeLength)/e.radius;
        quad({a,.024f,-w},{b,.024f,-w},{b,.024f,w},{a,.024f,w},warning,.085f,true);
        // Thickness in metres, within the 2 cm end inset and the 2.5 cm
        // bank guard regardless of the authored scale of this animal.
        line(a,-w,b,-w,.048f/e.radius,.62f);
        line(a,w,b,w,.048f/e.radius,.62f);
        line(b,-w,b,w,.04f/e.radius,.60f);
        if (e.reducedMotion) return;
        const float x=a+(b-a)*progress;
        quad({a,.026f,-w},{x,.026f,-w},{x,.026f,w},{a,.026f,w},warning,.08f,true);
        const int arrows=std::clamp(int(e.chargeLength/.7f),1,6);
        const float step=(b-a)/arrows, width=std::min(.28f/e.radius,step*.55f);
        for (int j=0;j<arrows;++j) {
            const float p=float(j)/arrows, start=a+step*(j+.5f)-width*.5f;
            const float alpha=.23f+.6f*smooth(p,p+.15f,progress);
            for (float sign:{-1.f,1.f}) line(start,sign*.55f*w,start+width,0,.048f/e.radius,alpha);
        }
    };
    auto warningArc=[&](float x,float r,float half,float progress) {
        if (progress>1) return;
        const bool cone=half<pi;
        const float begin=cone?-half:-pi/2, end=begin+2*half;
        V p{x,.024f,0};
        band(p,X,Z,0,r,begin,end,warning,.08f,true);
        band(p,X,Z,r-.035f,.035f,begin,end,warning,
             e.reducedMotion?.6f:.56f+.14f*std::sin(progress*tau*4),true);
        if (cone) for (float angle:{begin,end}) line(x,0,x+r*std::cos(angle),r*std::sin(angle),.027f,.55f);
        if (e.reducedMotion) return;
        band(p,X,Z,r-.14f,.05f,begin,begin+2*half*progress,warning,.76f,true);
        if (!cone) for (int j=0;j<12;++j) {
            const float a=j*tau/12.f, dx=std::cos(a), dz=std::sin(a);
            line(x+dx*(r+.04f),dz*(r+.04f),x+dx*(r+.15f),dz*(r+.15f),.032f,.5f);
        }
    };
    const auto id=art->species;
    if (id=="rhino") lane(t/.91f);
    if (id=="lion") warningArc(-.84f,1.7f,.54f,t/.77f);
    if (id=="buffalo") warningArc(-.2f,1.65f,pi,t/1.25f);
    if (id=="warthog") lane(t/.83f);
    if (id=="hyena") warningArc(.72f,.66f,pi,t/.89f);
    const V contact{art->x,art->y,art->z};
    if (e.reducedMotion) {
        if (since>=0 && since<.65f)
            band({art->x,.034f,art->z},X,Z,.31f,.055f,0,tau,flash,.68f,true);
        return;
    }
    // Crossed flecks approximate the original flipbooks without another
    // atlas. Ballistic positions depend only on time, including at 5x.
    auto fleck=[&](V p,float r,V color,float alpha) {
        const V top{p.x,p.y+r,p.z}, bottom{p.x,p.y-r,p.z};
        quad(top,{p.x-r*.55f,p.y,p.z},bottom,{p.x+r*.55f,p.y,p.z},color,alpha,false);
        quad(top,{p.x,p.y,p.z-r*.55f},bottom,{p.x,p.y,p.z+r*.55f},color,alpha,false);
    };
    auto burst=[&](float age,float force,int count) {
        if (age<0 || age>=.72f) return;
        const float u=age/.72f;
        fleck(contact,.22f*(1-u)*force,flash,.78f*(1-u));
        for (int j=0;j<count;++j) {
            const float angle=j*2.4f, r=force*(.03f+u*(.65f+.07f*(j%5)));
            fleck({art->x+std::cos(angle)*r,art->y+force*u*(2.1f+.24f*(j%3)-2*u),
                   art->z+std::sin(angle)*r},.074f*force*(1-u),j%2?flash:amber,.93f*(1-u));
        }
    };
    if (id=="rhino") {
        if (t>.88f && since<0) {
            const float x=-2.36f+2.12f*smooth(.88f,1.65f,t);
            for (int j=0;j<7;++j) {
                const float y=.65f+.38f*std::sin(j*tau/7), z=.34f*std::cos(j*tau/7), a=x-.17f*(j%3);
                quad({a-.6f,y,z},{a,y+.018f,z},{a,y-.018f,z},{a-.6f,y-.01f,z},ivory,.62f,false);
            }
        }
        const float u=since/.64f;
        if (u>=0 && u<1) {
            band({.86f,.65f,0},Y,Z,.22f+u*1.55f,.075f*(1-u),0,tau,flash,.55f*(1-u));
            for (int j=0;j<2;++j) band({.6f,.045f,0},X,Z,.35f+u*(1.8f+j*.35f),.09f*(1-u),
                                       -.9f,2.9f,amber,.6f*(1-u),true);
        }
        burst(since,1.15f,14);
    } else if (id=="lion") {
        // The first two slashes are ornamental. Only the third is the
        // committed hit, and it cannot be reached by winding up.
        for (float at:{1.05f,1.38f,1.75f}) {
            const float u=(t-at+.09f)/.51f;
            if (u>=0 && u<=1) for (int claw=-1;claw<=1;++claw) {
                const float sweep=u*1.4f;
                band({.62f+claw*.12f,1.07f+claw*.15f,.03f+claw*.18f},{-1,0,0},{0,.91f,.32f},
                     .825f+claw*.085f,.09f,pi*.04f+sweep,pi*1.22f+sweep,at==1.38f?amber:flash,
                     .8f*(1-smooth(.55f,1,u))*smooth(0,.16f,u));
            }
            burst(t-at,at==1.75f?.89f:.65f,5);
        }
    } else if (id=="buffalo") {
        for (int j=0;j<2;++j) {
            const float u=since/1.18f-j*.16f;
            if (u>0 && since<1.18f) band({-.03f,.025f,0},X,Z,.24f+u*2.7f,.043f*(1-u),0,tau,
                                         e.blocked?blue:amber,.62f*(1-u),true);
        }
        burst(since,1.4f,26);
    } else if (id=="warthog") {
        const float u=(t-1.24f)/.61f;
        if (u>=0 && u<1) for (float sign:{-1.f,1.f})
            band({.57f,.93f,sign*.25f},X,Y,.83f,.16f,.9f+u*1.1f,4.7f+u*1.1f,
                 flash,.76f*(1-smooth(.5f,1,u)));
        burst(since,.94f,7);
    } else {
        const float u=(t-1.21f)/.32f;
        if (u>=0 && u<1) for (float sign:{-1.f,1.f}) {
            const float close=1-smooth(0,.48f,u), a=sign>0?0:pi;
            band({.8f,1.05f+sign*.19f*close,.05f},X,Y,.38f+.07f*close,.065f,a,a+pi,
                 flash,.85f*(1-smooth(.52f,1,u)));
        }
        burst(since,.78f,5);
    }
    if (since<0) return;
    const float u=since/(e.duration-float(art->contact));
    for (int j=0;j<9;++j) {
        const float a=j*2.4f, r=(.16f+.84f*std::sqrt(u))*(.8f+.1f*(j%4));
        fleck({art->x+r*std::cos(a),.08f+u*(.28f+.14f*(j%3)),art->z+r*std::sin(a)},
              .07f+.13f*u,e.blocked?blue:dirt,.44f*(1-u)*(1-u));
    }
}
} // namespace wild::strike
