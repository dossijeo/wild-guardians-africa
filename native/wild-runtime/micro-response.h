#pragma once
#include "micro-interaction.h"
#include <cstdint>

namespace wild::hud::micro {

// Same atlas, same batch. No particles or timers are appended to a world.
inline const char* microAtlas(int cell) {
    static constexpr const char *names[]={
        "micro0","micro1","micro2","micro3","micro4","micro5","micro6","micro7",
        "micro8","micro9","micro10","micro11","micro12","micro13","micro14","micro15",
        "micro16","micro17","micro18","micro19","micro20","micro21","micro22","micro23",
        "micro24","micro25","micro26","micro27","micro28","micro29","micro30","micro31",
        "micro32","micro33","micro34","micro35","micro36","micro37","micro38","micro39",
        "micro40","micro41","micro42","micro43","micro44","micro45","micro46","micro47",
        "micro48","micro49","micro50","micro51","micro52","micro53","micro54","micro55",
        "micro56","micro57","micro58","micro59","micro60","micro61","micro62","micro63"
    };
    return names[cell];
}

template<class Renderer>
struct Response {
    Renderer &ui;
    float x,y;
    bool reduced;
    static constexpr std::uint32_t cream=0xffe39900, leaf=0x9efe6500, aqua=0x56dfff00, violet=0xc6a0ff00;
    void stamp(const char *id,float dx,float dy,float size,float alpha,std::uint32_t color=0xffffff00) const {
        if(!(size>0 && alpha>.005f))return;
        ui.sprite(id,x+dx-size*.5f,y+dy-size*.5f,size,size,color|unsigned(std::min(1.f,alpha)*255));
    }
    void cell(int id,float dx,float dy,float size,float alpha,std::uint32_t color=0xffffff00) const {
        stamp(microAtlas(id),dx,dy,size,alpha,color);
    }
    void glow(float dx,float dy,float size,float alpha,std::uint32_t tint=cream) const {
        stamp("seed-light",dx,dy,size,alpha,tint);
    }
    void offer(const Interaction &g,float alpha,bool accessible) const {
        const auto *a=g.style();
        if(!a)return;
        const auto &ps=g.pieces();
        if(a->type=="seeds")g.draw([&](int,float dx,float dy,float size,float fade){
            glow(dx,dy,1.7f*size,alpha*fade);
        });
        if(!accessible && a->gesture==Gesture::Gather)glow(0,0,66,alpha,a->type=="raincloud"?aqua:cream);
        if(!accessible && a->gesture==Gesture::Guide) {
            for(int i=0;i<32;++i)stamp("white",72*std::cos(.19634954f*i),72*std::sin(.19634954f*i),3,alpha*.8f,cream);
        }
        if(!accessible && a->type=="fireflies"){
            // Preserve collection order rather than connecting atlas indices.
            std::array<Point,Feedback::limit> path{};
            for(int i=0;i<a->count;++i)if(ps[i].order)path[ps[i].order-1]={ps[i].x,ps[i].y};
            for(int i=0;i<g.done();++i){
                const auto p=path[i];
                glow(p.x,p.y,14,alpha);
                if(i)for(int j=1;j<=4;++j){
                    const float t=j*.2f;
                    glow(p.x+(path[i-1].x-p.x)*t,p.y+(path[i-1].y-p.y)*t,6,alpha*.78f);
                }
            }
        }
        if(g.held()){const Point p=g.piece();glow(p.x,p.y,48,alpha);}
        for(int i=0;i<a->count;++i){
            const auto &p=ps[i];
            if(p.grabbed)glow(p.x,p.y,38,alpha*.76f);
            if(!p.order)continue;
            const auto &feedback=g.feedback();
            const auto &m=feedback.marks[i];
            const float t=std::clamp((feedback.elapsed-m.at)/.32f,0.f,1.f);
            if(a->type=="burrow")cell(49,p.x,p.y,21,alpha,0xb5906600u);
            if(reduced||t>=1)continue;
            if(a->gesture==Gesture::Scatter || a->gesture==Gesture::Brush){
                cell(a->cell,p.x+t*24*p.vx,p.y+t*(24*p.vy-10),a->size*(1-t*.55f),alpha*(1-t));
            } else if(a->gesture==Gesture::Pull){
                cell(a->cell,p.x,p.y-t*21,a->size*(1-t*.4f),alpha*(1-t));
                cell(49,p.x,p.homeY+4*t,14,alpha*(1-t));
            } else if(a->gesture==Gesture::Gather){
                cell(a->cell,p.x*(1-t),p.y*(1-t),a->size*(1-t*.6f),alpha*(1-t));
            } else if(a->gesture==Gesture::Collect && a->type!="fireflies"){
                cell(a->cell,p.x*(1-t),p.y*(1-t)-12*std::sin(t*3.14159f),a->size*(1-t*.6f),alpha*(1-t));
            }
        }
        g.draw([&](int id,float dx,float dy,float size,float fade){
            cell(id,dx,dy,size,alpha*fade);
        });
        g.drawFeedback(reduced,[&](Cue c,float dx,float dy,float size,float fade){
            stamp(c.glow?"seed-light":microAtlas(c.cell),dx,dy,size,alpha*fade);
        });
    }

    // Triggered exclusively by a confirmed receipt. The card owns the
    // counter flight. This layer illustrates the result at the crop or post.
    void success(const Interaction &g,float seconds) const {
        const auto *a=g.style();
        if(!a || seconds>=1.35f)return;
        const auto type=a->type;
        const auto &ps=g.pieces();
        const float u=reduced?1.f:std::min(1.f,seconds/.52f);
        const float fade=std::min(1.f,(1.35f-seconds)/.46f);
        const auto tint=a->effect=="G"?leaf:a->effect=="W"?aqua:a->effect=="D"?violet:cream;
        glow(0,0,72,fade*.9f,tint);
        if(reduced){
            const int shape=a->effect=="W"?33:a->effect=="G"?34:a->effect=="D"?37:7;
            cell(shape,0,0,34,fade);
            return;
        }
        const float half=std::sin(u*3.14159265f);
        const float t=std::min(1.f,seconds/.83f);
        if (u<1) for (int i=0;i<a->count;++i){
            const auto &p=ps[i];
            // The collected pieces already travelled once on contact.
            if(a->gesture==Gesture::Collect && p.order)continue;
            const float s=1-u;
            const float vx=p.vx!=0?p.vx:std::cos(p.phase),vy=p.vy!=0?p.vy:std::sin(p.phase);
            const float size=a->size*(1-.5f*u);
            if(a->gesture==Gesture::Scatter || a->gesture==Gesture::Brush){
                if(type=="branch"){
                    // A single resolved limb otherwise has no remaining pieces.
                    // Roll it out along the stroke with a small settling bounce.
                    const float side=std::abs(p.vx)>.1f?p.vx:1.f;
                    cell(59,p.x+side*22*u,p.y-8*std::abs(std::sin(6.2831853f*u)),size,s);
                    cell(45,p.x,p.y+9,17+12*u,s*.74f);
                    continue;
                }
                if(p.order)continue;
                const float rise=type=="birds"?30.f:type=="termites"||type=="hail"?-24.f:8.f;
                const float spread=18.f;
                cell(a->cell,p.x+vx*spread*u,p.y+vy*spread*u-rise*u,size,s);
            } else if(a->gesture==Gesture::Guide) {
                cell(i?55:54,p.x+26*u,p.y+16*u,size,s);
            } else if(a->gesture==Gesture::Rub){
                if(type=="storm")cell(17,p.x*s,-26+p.y*.3f*s,40,s*.54f);
                else if(type=="web")cell(50,p.x*(1+u),p.y*(1+u),size*s,s);
                else if(type=="lightning")glow(p.x*s,p.y*s,24,s,violet);
                else cell(24,p.x*.8f,p.y-17*u,size*.65f,s*.68f);
            } else if(a->gesture==Gesture::Swirl){
                const float r=42*s;
                cell(45,r*std::cos(p.phase+u*3),r*std::sin(p.phase+u*3),size*.55f,s,tint);
            } else if(a->gesture==Gesture::Pull) {
                if(!p.order)cell(41,p.x,p.y-u*28,size,s);
                cell(49,p.homeX,p.homeY+u*11,12,s);
            } else if(type=="feather"||type=="spirit"||type=="star"){
                cell(a->cell,half*14,-30*u+(type=="spirit"?9*half:0),size,s);
            } else if(type=="beetle"||type=="rareseed"){
                cell(a->cell,0,23*u,size*s,s);
            } else if(type=="rainbow"){
                const float ang=.18f+2.78f*i/(a->count-1);
                cell(39,44*std::cos(ang),-36*std::sin(ang),size,half);
            } else if(type=="raincloud"){
                cell(17,p.x*s,-29+p.y*.25f*s,42,s*.6f);
            } else if(type=="burrow"){
                cell(49,p.x,p.y,22,s);
            } else if(type=="flower") {
                cell(34,p.x,p.y,34+14*u,s);
            } else {
                const float lift=type=="seeds"?22.f:type=="goldenleaves"?8.f:12.f;
                const float base=type=="goldenleaves"?10.f:0.f;
                cell(a->cell,p.x*s,p.y*s+base-lift*half,size,s);
            }
        }
        if(a->effect=="W"){
            // One shower to the same furrow, darkening at the point of contact.
            for(int i=-2;i<=2;++i){
                glow(i*8.f,23,22,t*fade,0x76503400);
                const float rain=std::fmod(seconds*1.95f+i*.21f+1.f,1.f);
                if(seconds<.92f)cell(type=="hail"&&rain<.5f?57:33,8.f*i*(1-.5f*rain),-26+47*rain,14,fade);
            }
        }else if(a->effect=="G"){
            if(type=="butterflies"||type=="pollen"||type=="flower"||type=="heat")
                cell(34,0,5-16*t,22+16*t,fade);
            if(type=="pollen")glow(0,-8,24,t*fade,cream);
            if(type=="dustdevil"||type=="fog")glow(0,-19,52,t*fade,cream);
            for(int i=-1;i<=1;++i)glow(i*12.f,12-t*(i?23:38),14,t*fade,leaf);
        }else if(a->effect=="D"){
            glow(0,-10*u,23,fade,violet);
            if(type=="vortex"||type=="lightning")cell(37,0,-12*u,18,t*fade,violet);
        }else if(type=="seeds"||type=="grain"){
            cell(53,0,4,19+16*u,fade);
        }
    }
};
} // namespace wild::hud::micro
