#pragma once
#include "world-frame.h"
#include <algorithm>
#include <cmath>

namespace wild::render {
// The same unlit, alpha blended geometry pass as the village contacts.
// All phases are absolute: a paused or repeated picture has identical vertices.
template<class Terrain,class Vertex,class Triangle>
void fieldGeometry(const WorldEffect &e,const Terrain &terrain,Vertex vertex,Triangle tri) {
    constexpr float tau=6.283185307f;
    const float sn=std::sin(e.toX), cs=std::cos(e.toX);
    auto height=[&](float x,float z){return terrain.height(x,z,e.y);};
    auto ring=[&](float x,float y,float z,float r,float a,int n) {
        auto edge=[&](float radius,float angle) {
            return vertex(x+radius*std::cos(angle),y,z+radius*std::sin(angle),.56f,.75f,.76f,a);
        };
        auto p=edge(r,0), q=edge(.86f*r,0);
        for (int i=1;i<=n;++i) {
            auto f=edge(r,tau*i/n), g=edge(.86f*r,tau*i/n);
            tri(p,q,f); tri(f,q,g); p=f; q=g;
        }
    };
    if (e.kind=="field-build") {
        // Stay aligned to the accepted span, including slopes and narrow ends.
        // Small banks of dust rise in succession over a lit foundation.
        auto point=[&](float u,float v,float lift,float a) {
            const float x=e.x+u*cs+v*sn, z=e.z-u*sn+v*cs;
            return vertex(x,height(x,z)+lift,z,1.f,.72f,.32f,a);
        };
        const float h=.5f*e.radius;
        for (float side : {-.24f,.24f}) {
            auto a=point(-h,0,.19f,.86f),b=point(h,0,.19f,.86f),
                 c=point(-h,side,.16f,0),d=point(h,side,.16f,0);
            tri(a,b,c); tri(b,c,d);
        }
        for (int i=0;i<7;++i) {
            const float u=std::fmod(e.age/1.2f+i*.381966f,1.f);
            const float along=h*(i-3)/3.f, across=(i%2?1.f:-1.f)*(.065f+.21f*u);
            const float x=e.x+along*cs+across*sn, z=e.z-along*sn+across*cs;
            const float y=height(x,z)+.23f+u*(.48f+.19f*(i%3));
            const float radius=.28f+.24f*u;
            const float opacity=.71f*std::sin(u*3.14159265f);
            auto center=vertex(x,y,z,1.f,.84f,.56f,opacity);
            for (int plane=0;plane<3;++plane) {
                auto rim=[&](float angle) {
                    const float a=radius*std::cos(angle),b=radius*std::sin(angle);
                    return vertex(x+(plane==1?0:a),y+(plane==0?0:b),z+(plane==1?a:plane==0?b:0),
                                  .81f,.54f,.31f,0);
                };
                auto prev=rim(0);
                for (int j=1;j<=6;++j) {
                    auto next=rim(tau*j/6);
                    tri(center,prev,next);
                    prev=next;
                }
            }
        }
        return;
    }
    if (e.kind=="field-foam") {
        // Two ragged crests roll away from the shoulders and dissolve astern.
        // Leave an opening behind the feet and alternate the hand splashes.
        const float phase=e.reducedMotion?.22f:e.age/1.3f;
        const float alpha=e.toY*e.toZ;
        for(int bank=0;bank<2;++bank){
            const float side=bank?1.f:-1.f;
            const float cycle=phase+.5f*bank;
            auto cell=[&](float lateral,float along,float y,float a){
                return vertex(e.x+e.radius*(side*lateral*cs+along*sn),e.y+.025f+y,
                              e.z+e.radius*(along*cs-side*lateral),.82f,.96f,1.f,a*alpha);
            };
            for(int i=0;i<17;++i){
                const float u=std::fmod(cycle+i*.381966f,1.f);
                const float spread=.67f+.72f*u+.13f*std::sin(2.4f*i+tau*phase);
                const float forward=1.07f-u*2.7f;
                const float k=std::sin(u*tau*.5f), size=.10f+.12f*k;
                const auto center=cell(spread,forward,.017f,.85f*k);
                auto prev=cell(spread+size,forward,0,0);
                for(int n=1;n<=6;++n){
                    const float angle=n*tau/6;
                    auto edge=cell(spread+size*std::cos(angle),forward+size*1.6f*std::sin(angle),0,0);
                    tri(center,prev,edge);
                    prev=edge;
                }
            }
            if(!e.reducedMotion)for(int i=0;i<6;++i){
                const float u=std::fmod(cycle+.031f*i,1.f)*3.2f;
                if(u>=1)continue;
                const float l=.84f+u*(.5f+.09f*i), f=.77f-.19f*i;
                const float h=e.radius*1.9f*u*(1-u), a=.78f*(1-u);
                auto top=cell(l,f,h+.041f,a),low=cell(l,f,h-.02f,0),
                     left=cell(l-.048f,f-.03f,h,a),right=cell(l+.048f,f+.03f,h,a);
                tri(top,left,right);tri(low,right,left);
            }
        }
        return;
    }
    if (e.kind=="field-ripple") {
        const float u=e.age/.85f;
        ring(e.x,e.y+.015f,e.z,.06f+.43f*u,.48f*(1-u)*(1-u),24);
        return;
    }
    // A solid diamond in two planes, tilted along the particle's flight.
    auto fleck=[&](float x,float y,float z,float w,float h,float tilt,
                   float r,float g,float b,float a) {
        auto p=[&](float dx,float dy,float dz) {return vertex(x+dx,y+dy,z+dz,r,g,b,a);};
        auto top=p(tilt,h,0), bottom=p(-tilt,-h,0);
        for (int k=0;k<2;++k) {
            auto l=p((1-k)*w,0,k*w), right=p((k-1)*w,0,-k*w);
            tri(top,l,right); tri(bottom,right,l);
        }
    };
    if (e.kind=="field-pour") {
        // 43 authored pairs at 37 ms. Only sample the live portion of the
        // stream. Never invent a can in midair when the pose is unavailable.
        for (int i=0;i<43;++i) {
            const float t=e.age-.52f-.037f*i;
            if (t<0 || t>=.81f) continue;
            const float angle=i*2.4f, dx=.13f*std::sin(angle), dz=.13f*std::cos(angle);
            const float x=e.x+dx,z=e.z+dz,y=height(x,z)+.035f;
            if (t<.34f) {
                if ((e.toX==0 && e.toY==0 && e.toZ==0) || e.toY<=e.y+.20f) continue;
                const float u=t/.34f;
                for (float side:{-.018f,.018f})
                    fleck(e.toX+(x-e.toX)*u+side,e.toY+(y-e.toY)*u*(.12f+.88f*u),
                          e.toZ+(z-e.toZ)*u-side,.014f,.027f,0,.54f,.80f,.83f,.83f);
            } else {
                const float u=(t-.34f)/.47f;
                if (i%3==0) ring(x,y,z,.035f+.12f*u,.36f*(1-u),10);
                for (float side:{-1.f,1.f})
                    fleck(x+side*dx*u,y+.30f*u*(1-u),z+side*dz*u,.014f,.019f,0,.61f,.84f,.83f,.84f*(1-u));
            }
        }
        return;
    }
    if (e.kind=="field-reap") {
        const float t=e.age-.48f;
        if (t<0 || t>=2.5f) return;
        // Four ears converge toward the harvester while twelve turning
        // leaves disperse, then settle on the local ground.
        for (int i=0;i<4;++i) {
            const float sx=i%2?.78f:-.86f, sz=i<2?-.62f:.58f;
            const float u=t/(1.05f+.07f*i);
            if (u<1) {
                const float x=sx*(1-u), z=sz*(1-u)-.84f*u;
                fleck(e.x+cs*x+sn*z,e.y+.98f-.46f*u+(2.6f+.36f*i)*u*(1-u),e.z-sn*x+cs*z,
                      .057f,.15f,.08f*std::sin(3*t+i),.86f,.68f,.32f,1);
            }
            for (int j=0;j<3;++j) {
                const float angle=2.4f*(3*i+j), x=e.x+cs*sx+sn*sz+.38f*t*std::cos(angle);
                const float z=e.z-sn*sx+cs*sz+.38f*t*std::sin(angle);
                const float y=std::max(height(x,z)+.09f,e.y+.88f+t*(.74f+.3f*j-1.2f*t));
                fleck(x,y,z,.08f,.095f,.075f*std::sin(angle+6*t),.44f+.08f*j,.58f+.06f*j,.23f,
                      std::min(1.f,(2.5f-t)*2));
            }
        }
        return;
    }
    const bool step=e.kind=="field-dust";
    const float t=step?e.age:e.age-.56f, life=step?1.25f:2.5f;
    if (t<0 || t>=std::max(1.55f,life)) return;
    const float x0=e.x+(step?0:.12f*(cs+sn)), z0=e.z+(step?0:.12f*(cs-sn));
    // Four low puffs on a step, six on a hoe strike. Transparent rims
    // fade by interpolation in three planes rather than a texture pass.
    for (int i=0;i<(step?4:6);++i) {
        const float u=t/(.85f+.14f*((3*i+2)%6));
        if (u>=1) continue;
        const float angle=i*2.4f+e.toX, spread=(step?.55f:1.05f)*(.08f+.25f*u);
        const float x=x0+spread*std::sin(angle), z=z0+spread*std::cos(angle);
        const float size=(step?.095f:.175f)*(1+1.4f*u);
        const float y=height(x,z)+.065f+size*.7f*u;
        auto cloud=[&](float dx,float dy,float dz,float alpha=0.f){
            return vertex(x+dx,y+.66f*dy,z+dz,step?.77f:.68f,step?.65f:.53f,step?.47f:.33f,alpha);
        };
        const auto center=cloud(0,0,0,(step?.24f:.37f)*(1-u));
        for (int j=0;j<3;++j) {
            const auto p=cloud(j==0?size:0,j==1?size:0,j==2?size:0);
            const auto q=cloud(j==0?-size:0,j==1?-size:0,j==2?-size:0);
            const auto a=cloud(j==2?size:0,j==0?size:0,j==1?size:0);
            const auto b=cloud(j==2?-size:0,j==0?-size:0,j==1?-size:0);
            tri(center,p,a); tri(center,a,q); tri(center,q,b); tri(center,b,p);
        }
    }
    if (t>=life) return;
    for (int i=0;i<(step?4:19);++i) {
        const float angle=i*2.4f+e.toX, speed=(step?.45f:1.35f)*(.45f+.09f*(i%7));
        const float up=step?.3f+.15f*i:1.3f+.25f*(i%7);
        const float flight=2*up/9.81f, age=std::min(t,flight*1.35f);
        const float d=age*speed+.045f;
        const float x=x0+d*std::cos(angle), z=z0+d*std::sin(angle);
        const float bounce=age<flight?age*(up-4.905f*age):(age-flight)*(.35f*up-4.905f*(age-flight));
        const float w=step?.016f:.025f+.006f*(i%7);
        const float ground=height(x,z);
        const float y=std::max(ground,e.y+bounce+(ground-e.y)*age/(flight*1.35f));
        fleck(x,y+w,z,w,.83f*w,w*.6f*std::sin(angle+8*age),step?.66f:.50f+.03f*(i%5),
              step?.55f:.36f+.025f*(i%5),step?.39f:.24f,std::min(1.f,(life-t)*2));
    }
}
} // namespace wild::render
