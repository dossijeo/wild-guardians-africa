#pragma once
#include "ui-vertex.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

namespace wild::hud {
// Atmospheric layer from the overlay lab. One batch with the HUD, using the
// existing white texel. Coordinates and phase are independent of frame rate.
class Atmosphere {
    struct Point { float x,y; };
    struct Seed { float x,y,a,r,speed,size,phase; };
    using Color=std::uint32_t;
    static constexpr float tau=6.283185307f;
    std::vector<UiVertex> &out;
    UiVertex sample;
    float w,h,p,A;
    static float smooth(float u) {
        u=std::clamp(u,0.f,1.f);
        return u*u*(3-2*u);
    }
    static const Seed &seed(int i) {
        static const auto bank=[] {
            std::array<Seed,58> values{};
            unsigned i=0;
            for (auto &s:values) {
                unsigned n=14321+713*i++;
                auto roll=[&]() {
                    unsigned t=(n+=0x6d2b79f5u);
                    t=(t^(t>>15))*(t|1u);
                    t^=t+(t^(t>>7))*(t|61u);
                    return float(t^(t>>14))/4294967296.f;
                };
                s={roll(),roll(),roll()*tau,roll(),.5f+roll(),.45f+roll(),roll()};
            }
            return values;
        }();
        return bank[i];
    }
    void add(Point q,Color c,float a) {
        auto v=sample;
        v.x=q.x; v.y=q.y;
        v.r=((c>>16)&255)/255.f; v.g=((c>>8)&255)/255.f; v.b=(c&255)/255.f;
        v.a=std::clamp(a*A,0.f,1.f);
        out.push_back(v);
    }
    void fan(Point o,float rx,float ry,Color c,float opacity,int count=8,float angle=0,float rim=0) {
        if (opacity*A<.001f) return;
        auto at=[&](float a){return Point{o.x+rx*std::cos(a),o.y+ry*std::sin(a)};};
        auto prev=at(angle);
        for (int i=1;i<=count;++i) {
            auto next=at(angle+tau*i/count);
            add(o,c,opacity); add(prev,c,rim); add(next,c,rim);
            prev=next;
        }
    }
    void line(Point a,Point b,float width,Color c,float opacity) {
        const float dx=b.x-a.x,dy=b.y-a.y, k=.5f*width/std::max(.001f,std::hypot(dx,dy));
        const Point l{a.x-dy*k,a.y+dx*k},r{a.x+dy*k,a.y-dx*k};
        const Point u{b.x-dy*k,b.y+dx*k},v{b.x+dy*k,b.y-dx*k};
        for (auto q:{l,r,u,r,v,u}) add(q,c,opacity);
    }
    void ellipse(Point o,float rx,float ry,Color c,float opacity,float width) {
        if(opacity*A<.001f)return;
        Point prev{o.x+rx,o.y};
        for(int i=1;i<=64;++i) {
            Point next{o.x+rx*std::cos(tau*i/64),o.y+ry*std::sin(tau*i/64)};
            line(prev,next,width,c,opacity);
            prev=next;
        }
    }
    void spark(Point o,float size,Color c,float opacity) {
        line({o.x-size,o.y},{o.x+size,o.y},.9f,c,opacity);
        line({o.x,o.y-size},{o.x,o.y+size},.9f,c,opacity);
    }
    // A sparse radial falloff around the perimeter leaves the centre clear.
    void shade(Color c,float strength) {
        auto point=[&](int i,int j) {
            const float x=i/6.f-1,y=j/4.f-1;
            add({w*i/12,h*j/8},c,strength*smooth((std::hypot(x,y)-.78f)/.58f));
        };
        for(int j=0;j<8;++j) for(int i=0;i<12;++i) {
            point(i,j);point(i+1,j);point(i,j+1);
            point(i,j+1);point(i+1,j);point(i+1,j+1);
        }
    }
  public:
    Atmosphere(std::vector<UiVertex> &v,UiVertex white,float width,float height,float phase,float intensity)
        :out(v),sample(white),w(width),h(height),p(phase),A(intensity) {}
    void danger(bool critical) {
        const Color c=critical?0xf44734:0xf95336;
        shade(0x670d13,critical?.33f:.25f);
        const float r=1-(1-p)*(1-p)*(1-p);
        for(float x:{-.05f*w,1.05f*w})
            fan({x,h*(.52f+.08f*std::sin(p*3))},.154f*w,.462f*w,c,.38f*(critical?1:1-.16f*r),18);
        for(int i=0;i<(critical?18:26);++i) {
            const auto &s=seed(i);
            const float dir=i%2?-1.f:1.f;
            Point o{(i%2?w:0)+dir*w*(.01f+s.r*.18f)*r,h*(s.y+.045f*std::sin(p*2+s.a))};
            const float len=(critical?16:23)*w/960*s.size*(1-p*.5f);
            line(o,{o.x-dir*len,o.y+(o.y-h*.5f)*.035f},1.15f,c,(critical?.3f:.18f)*(1-p*.5f));
            fan(o,7*s.size,7*s.size,c,.4f);
        }
        if(critical) {
            const float q=smooth(p/.65f);
            ellipse({.5f*w,.52f*h},w*(.58f-q*.075f),h*(.67f-q*.085f),c,.14f,2.5f);
            for(float x:{0.f,w}) for(float y:{0.f,h}) {
                const float dx=x?-w:w,dy=y?-h:h;
                Point elbow{x+.045f*dx,y+.12f*dy};
                line({x,y},elbow,1.3f,c,.28f);
                line(elbow,{x+.032f*dx,y+.19f*dy},1.3f,c,.28f);
            }
        }
    }
    void gold(bool victory) {
        const Color c=victory?0xffcf6f:0xffc864;
        const int beams=victory?15:11;
        const Point sun{w*.49f,h*(victory?.18f:-.09f)};
        const float len=.9f*std::hypot(w,h), radius=w*(victory?.55f:.44f);
        for(int i=0;i<beams;++i) {
            const float a=tau*i/beams+p*.11f+std::sin(i*4.7f)*.13f;
            const float b=.026f+.008f*std::sin(i*1.9f+p*1.2f);
            add(sun,c,.21f);
            for(float angle:{a-b,a+b}) add({sun.x+std::cos(angle)*len,sun.y+std::sin(angle)*len},c,0);
        }
        fan(sun,radius,radius*.64f,c,.23f,24);
        const float r=1-(1-p)*(1-p)*(1-p);
        ellipse({w*.5f,h*.52f},w*(.1f+.6f*r),h*(.15f+.8f*r),c,.13f*(1-smooth((p-.45f)/.47f)),1.6f);
        if(victory) {
            ellipse({w*.5f,h*.45f},w*.31f,h*.42f,c,.065f,.8f);
            for(int i=0;i<20;++i) {
                const float a=tau*i/20+p*.16f;
                fan({w*(.5f+.31f*std::cos(a)),h*(.45f+.42f*std::sin(a))},2.5f,2.5f,c,.35f,4,a,.35f);
            }
        }
        for(int i=0;i<(victory?58:32);++i) {
            const auto &s=seed(i);
            const float q=std::clamp(p*1.25f-s.phase*.3f,0.f,1.f);
            const float a=smooth(q/.16f)*(1-smooth((q-.65f)/.35f))*(.25f+s.r*.4f);
            if(a*A<.001f)continue;
            Point o{w*((i%2?.68f:.03f)+s.x*.29f+std::sin(s.a+q*3)*.014f),h*(1.03f-s.y*.4f-q*(.22f+s.speed*.17f))};
            const float size=(1.6f+s.r*2.2f)*std::max(.6f,w/1000);
            fan(o,size*5,size*5,c,a*.75f);
            fan(o,size,size,c,a,4,s.a+q*.8f,a);
            if(i%7==0)spark(o,size*2.4f,0xfff1b5,a*.55f);
        }
    }
    void night() {
        const float x=w*(-.65f+2.2f*p);
        auto edge=[&](int i,bool bottom){
            constexpr float stops[]={-.7f,-.128f,.08f,.6f},alpha[]={0,.13f,.065f,0};
            add({x+w*stops[i]+(bottom?-.22f:.22f)*h,bottom?h:0},i<2?0x353288:0x9687f3,alpha[i]);
        };
        for(int i=0;i<3;++i) {
            edge(i,false);edge(i,true);edge(i+1,true);
            edge(i+1,true);edge(i+1,false);edge(i,false);
        }
        for(float side:{.08f,.92f}) fan({w*side,h*(.18f+p*.13f)},w*.4f,w*.208f,0x786dd8,.23f,20);
        for(int i=0;i<28;++i) {
            const auto &s=seed(i);
            Point o{w*(s.x<.5f?s.x*.53f:.735f+(s.x-.5f)*.53f),h*(.04f+s.y*.39f-p*.022f)};
            const float a=(.5f+.5f*std::sin(s.a+p*5))*(.2f+s.r*.25f);
            fan(o,6+s.size*3,6+s.size*3,0xbabcff,a*.75f);
            if(i%3==0)spark(o,1.6f+s.size,0xced4ff,a);
        }
    }
    void defeat() {
        shade(0x11080c,.46f);
        for(int i=0;i<6;++i) {
            const float r=w*(.20f+p*.045f);
            fan({w*(i%2?1.05f:-.05f),h*(.05f+i*.19f+p*.04f)},r*.8f,r*1.4f,0x300e19,.8f,16);
        }
        for(int i=0;i<22;++i) {
            const auto &s=seed(i);
            Point o{w*((i%2?.79f:.03f)+s.x*.18f+std::sin(s.a+p*3)*.011f),h*(s.y*.7f+.05f+p*(.2f+s.r*.12f))};
            const float a=(1-p*.65f)*(.2f+s.r*.25f);
            fan(o,7+s.size*3,7+s.size*3,0xdb5836,a*.7f);
            fan(o,1.1f+s.r,1.1f+s.r,0xb43e30,a,4,s.a-p*.4f,a);
        }
    }
};
} // namespace wild::hud
