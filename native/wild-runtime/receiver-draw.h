#pragma once
#include "receiver-art.h"
#include "world-frame.h"
#include <algorithm>
#include <cmath>
#include <vector>

namespace wild::receiver {
// Sample from the committed age, including on an accelerated frame or
// a mid-collapse load. No emitter thread, physics body or frame history.
template<class Terrain,class Vertex>
void draw(const WorldEffect &e,const Terrain &terrain,std::vector<Vertex> &out) {
    if (e.age>=e.duration) return;
    constexpr float tau=6.283185307f;
    struct V { float x,y,z; };
    const float c=std::cos(e.toX),s=std::sin(e.toX);
    auto clamp=[](float v){return std::clamp(v,0.f,1.f);};
    auto ease=[&](float v){v=clamp(v);return v*v*(3-2*v);};
    auto tint=[](V col,float k){return V{col.x*k,col.y*k,col.z*k};};
    auto vertex=[&](V p,V col,float a) {
        return Vertex{e.x+c*p.x+s*p.z,e.y+p.y,e.z-s*p.x+c*p.z,col.x,col.y,col.z,a};
    };
    auto floor=[&](float x,float z) {
        return terrain.height(e.x+c*x+s*z,e.z-s*x+c*z,e.y)-e.y;
    };
    auto quad=[&](Vertex a,Vertex b,Vertex d,Vertex f) {
        out.insert(out.end(),{a,b,d,a,d,f});
    };
    // Two soft lobes and a horizontal cap are visible from either side
    // and overhead. Alpha is interpolated down to zero at the perimeter.
    auto puff=[&](V p,float r,V col,float a) {
        if (a<.002f || r<=0) return;
        const auto middle=vertex(p,col,a);
        for (int axis=0;axis<3;++axis) {
            Vertex first{};
            for (int i=0;i<=6;++i) {
                const float ca=std::cos(i*tau/6)*r,sa=std::sin(i*tau/6)*r;
                const V v{p.x+(axis==0?0:ca),p.y+(axis==1?0:sa),p.z+(axis==0?ca:axis==1?sa:0)};
                const auto next=vertex(v,col,0);
                if (i) out.insert(out.end(),{middle,first,next});
                first=next;
            }
        }
    };
    if (e.kind=="receiver-block") {
        // Three ivory ripples, the central flash and seven jade streaks.
        // The stationary dome and the attacker's arc are separate owners.
        const float k=e.radius,t=e.age;
        const V ivory{1,.94f,.78f},jade{.612f,.843f,.792f};
        auto rim=[&](float a,float r,float w,float alpha,V col) {
            return vertex({std::cos(a)*r*k,(.86f+r*std::sin(a))*k,w*k},col,alpha);
        };
        if (t<.34f) puff({0,.86f*k,.02f*k},k*(.26f+.64f*t/.34f),{.77f,.91f,.83f},.85f*(1-t/.34f));
        for (int i=0;i<3 && t<.7f;++i) {
            const float u=t/.7f-i*.12f;
            if (u<=0) continue;
            const float a=.6f*(1-u),r=u*.88f;
            auto lo=rim(0,r,.024f,a,ivory),hi=rim(0,r+.026f,.024f,a,ivory);
            for (int j=1;j<=28;++j) {
                const float phi=j*tau/28;
                auto l=rim(phi,r,.024f,a,ivory),h=rim(phi,r+.026f,.024f,a,ivory);
                quad(lo,hi,h,l);
                lo=l;hi=h;
            }
        }
        for (int i=0;i<7;++i) {
            const float u=t/(.49f+.06f*(i%4)),phi=tau*i/7+.24f;
            if (u>=1) continue;
            const float r=.08f+1.12f*u,alpha=.82f*(1-u);
            quad(rim(phi-.04f,r,.05f,alpha,jade),rim(phi,r+.29f,.08f,0,jade),
                 rim(phi+.04f,r,.05f,alpha,jade),rim(phi,r*.71f,.05f,0,jade));
        }
        return;
    }

    // A faceted solid with a long axis for wood and a short axis for stone.
    auto chip=[&](V p,V size,float spin,V col,float a) {
        const float dx=.5f*size.y*std::sin(spin),dy=.5f*size.y*std::cos(spin);
        const auto top=vertex({p.x+dx,p.y+dy,p.z},tint(col,1.22f),a),
                   low=vertex({p.x-dx,p.y-dy,p.z},tint(col,.62f),a),
                   left=vertex({p.x-.5f*size.x,p.y,p.z-.36f*size.z},col,a),
                   right=vertex({p.x+.5f*size.x,p.y,p.z-.36f*size.z},tint(col,.85f),a),
                   front=vertex({p.x,p.y,p.z+.56f*size.z},col,a);
        out.insert(out.end(),{top,left,right,top,right,front,top,front,left,
                              low,right,left,low,front,right,low,left,front});
    };
    // A short ballistic solution. Rebounds lose vertical speed and slide,
    // with an independent floor sample at each final horizontal position.
    auto toss=[&](V p,V v,V size,V col,float t,float life,float bounce,float spin,bool house) {
        if (t<0 || t>=life) return;
        const float g=house?8.f:9.81f,rest=(house?.028f:0.f)+size.y*(house?.23f:.36f);
        const float end=std::sqrt(v.y*v.y+2*g*std::max(0.f,p.y-rest));
        const float hit=(v.y+end)/g;
        float slide=std::min(t,hit),turn=slide;
        if (t<hit) p.y+=t*(v.y-.5f*g*t);
        else {
            p.y=rest;
            float dt=t-hit,up=end*bounce,drag=house?.54f:.64f;
            for (int j=0;j<2 && dt>0;++j) {
                const float step=std::min(dt,2*up/g);
                slide+=step*drag;
                turn+=step*drag*.8f;
                p.y=rest+step*(up-.5f*g*step);
                up*=bounce;drag*=house?.54f:.64f;dt-=step;
            }
        }
        p.x+=slide*v.x;p.z+=slide*v.z;
        const float h=floor(p.x,p.z);
        p.y=std::max(p.y+h*ease(t/hit),h+rest);
        chip(p,size,spin*turn,col,ease((life-t)/.32f));
    };
    // Local deterministic scatter, independent of the campaign RNG.
    unsigned seed=2481;
    auto rand=[&](){
        seed=1664525u*seed+1013904223u;
        return float(seed>>8)/16777216.f;
    };
    const float t=e.age;
    const bool wood=e.kind=="receiver-wood",stone=e.kind=="receiver-stone";
    if (wood || stone || e.kind=="receiver-adobe") {
        const V col=wood?V{.71f,.553f,.345f}:stone?V{.639f,.647f,.608f}:V{.718f,.518f,.376f};
        for (int j=0;j<(wood?14:13);++j) {
            const float w=.04f+.06f*rand();
            const auto size=wood?V{w*.45f,.12f+.13f*rand(),.32f*w}:V{w,w*(.65f+.5f*rand()),w*.76f};
            const V p{.18f*(rand()-.5f),.89f+.18f*rand(),.012f};
            const V v{2.2f*rand()-1.1f,.2f+1.45f*rand(),.65f+rand()};
            toss(p,v,size,col,t,2.5f,wood?.24f:stone?.34f:.16f,10*rand()-5,false);
        }
        for (int j=0;j<(stone?2:4);++j) {
            const float u=clamp(t/(1.45f+.44f*j)),r=wood?.45f:.67f;
            puff({(rand()-.5f)*(.18f+u),.98f+.36f*u,.1f+.42f*u},
                 r*(.24f+.95f*u),col,.44f*(1-u)*(1-u));
        }
        return;
    }

    const float w=e.radius,h=e.toY,d=e.toZ;
    const bool ash=e.kind=="receiver-ash",fall=e.kind=="receiver-fall";
    const float duration=e.duration-float(debrisLife);
    const float phase=ash?1.f:fall?clamp(t/duration):0.f;
    const float descent=ease(phase)*ease(phase);
    if (!ash && phase<1) {
        const int plumes=e.kind=="receiver-haze"?1:3;
        for (int j=0;j<plumes;++j) for (int i=0;i<7;++i) {
            const float u=std::fmod(t/4.8f+i/7.f+j*.3f,1.f);
            const float a=tau*(.23f+j/3.f),x=.76f*w*std::cos(a),z=.76f*d*std::sin(a);
            const float y=(1-descent)*.49f*h+u*(4.4f+1.1f*u);
            puff({x+.49f*u,y,z+.25f*std::sin(tau*u)},.4f+1.11f*u,{.325f,.319f,.28f},
                 .52f*(1-ease((phase-.43f)/.5f))*4*u*(1-u));
        }
    }
    if (!fall && !ash) return;

    // DEST: ash starts at .83 damage. Upper and lower bursts start at
    // .79 and .969 respectively. Fragments can outlast the ruined mesh.
    const float spread=ease((phase*.21f-.04f)/.17f);
    if (spread>.001f) for (int i=0;i<175;++i) {
        const float a=tau*rand(),r=.9f*std::sqrt(rand()),x=w*r*std::cos(a),z=d*r*std::sin(a);
        const float y=floor(x,z)+.035f+.14f*(1-r*r)*(1-r*r);
        const float k=(.07f+.21f*rand())*spread,shade=.14f+.11f*rand();
        const V color{shade*1.08f,shade,shade*.96f};
        quad(vertex({x-k,y,z},color,.95f),vertex({x,y+.016f,z+k*.65f},color,.95f),
             vertex({x+k,y,z},color,.95f),vertex({x,y-.01f,z-k*.65f},color,.95f));
    }
    if (ash) return;
    for (int stage=0;stage<2;++stage) {
        const float at=t-(stage?duration*(.969f-.79f)/.21f:0.f);
        if (at<0 || at>=debrisLife) continue;
        seed=stage?7123u:379u;
        const float level=stage?.9f:h*.69f;
        for (int i=0;i<(stage?56:39);++i) {
            const float a=tau*rand(),r=std::sqrt(rand())*.78f,b=.075f+.21f*rand();
            const float dx=std::cos(a),dz=std::sin(a);
            const V p{w*r*dx,level+.61f*rand(),d*r*dz};
            const V v{dx*(1.2f+1.8f*rand()),1.8f+3.5f*rand(),dz*(1.2f+1.8f*rand())};
            const V size{b*(.6f+rand()),b*(.7f+2.5f*rand()),b*(.5f+rand())};
            const float life=3.5f+2.2f*rand(),spin=5*rand()-2.5f;
            toss(p,v,size,tint({.33f,.24f,.18f},.6f+rand()*.8f),at,life,.18f,spin,true);
        }
        for (int i=0;i<21;++i) {
            const float a=tau*i/21,r=.65f+.4f*rand(),u=clamp(at/(2+2*rand()));
            const float x=std::cos(a)*(r*w+at*.45f),z=std::sin(a)*(r*d+at*.38f);
            puff({x,floor(x,z)+.43f+u*1.6f,z},(.6f+rand())*(.62f+u),{.7f,.67f,.59f},.46f*(1-u));
        }
    }
}
} // namespace wild::receiver
