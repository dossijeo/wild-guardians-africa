#pragma once
#include "micro-feedback.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <string>
#include <string_view>

namespace wild::hud::micro {

// Visual data only. Coordinates are in HUD units relative to the projected
// anchor. Timing of a ticket, payments and eligibility stay in the campaign.
enum class Gesture { Collect, Catch, Scatter, Brush, Rub, Swirl, Gather, Pull, Hold, Guide };
struct Art {
    std::string_view type;
    Gesture gesture;
    int cell, count, size, frames=1, fps=0;
    float tap=0;
};

inline constexpr Art styles[]{
    {"seeds",Gesture::Collect,0,14,24},
    {"fireflies",Gesture::Collect,1,18,20},
    {"birds",Gesture::Scatter,2,7,36,4,9},
    {"butterflies",Gesture::Collect,8,9,32,4,7},
    {"beetle",Gesture::Catch,12,1,38},
    {"locusts",Gesture::Scatter,13,16,27,3,12},
    {"termites",Gesture::Brush,16,18,19},
    {"raincloud",Gesture::Gather,17,8,58},
    {"fire",Gesture::Rub,19,9,45,5,11},
    {"storm",Gesture::Rub,28,10,58},
    {"feather",Gesture::Catch,32,1,42,1,0,1},
    {"dew",Gesture::Catch,33,10,23,1,0,.8f},
    {"flower",Gesture::Hold,34,3,39},
    {"spirit",Gesture::Catch,35,1,43},
    {"goldenleaves",Gesture::Collect,36,12,28},
    {"star",Gesture::Catch,37,1,36,1,0,1},
    {"pollen",Gesture::Gather,38,18,18},
    {"rainbow",Gesture::Gather,39,15,21},
    {"rareseed",Gesture::Catch,40,1,39,1,0,1},
    {"weeds",Gesture::Pull,41,6,36},
    {"ants",Gesture::Brush,42,22,17},
    {"burrow",Gesture::Catch,44,4,34,1,0,1},
    {"dustdevil",Gesture::Swirl,45,14,42},
    {"fog",Gesture::Rub,46,7,74},
    {"pathleaves",Gesture::Brush,47,13,25},
    {"spores",Gesture::Scatter,48,19,20},
    {"debris",Gesture::Brush,49,10,27},
    {"web",Gesture::Rub,50,3,63},
    {"insects",Gesture::Scatter,51,22,16},
    {"grain",Gesture::Gather,52,14,22},
    {"snake",Gesture::Guide,54,9,23},
    {"thornseeds",Gesture::Brush,56,10,27},
    {"hail",Gesture::Brush,57,22,20},
    {"vortex",Gesture::Swirl,45,22,49},
    {"gust",Gesture::Brush,58,14,43},
    {"branch",Gesture::Brush,59,1,75},
    {"lightning",Gesture::Rub,25,5,62,3,10},
    {"heat",Gesture::Rub,61,7,63},
    {"fallingdebris",Gesture::Brush,60,9,30},
    {"smoke",Gesture::Rub,24,13,56}
};

struct Piece {
    float x=0, y=0, phase=0, progress=0;
    bool grabbed=false;
};

// This snapshot has no ticket, input state or authority. Keep it only
// through the short fade that follows an actual completion gesture.
struct Afterglow {
    Feedback feedback;
    std::array<Piece,Feedback::limit> pieces{};
    Cue cue{};
    int count=0;
    float ending=0;
    void step(float dt,bool visible) {
        if (!count) return;
        if (std::isfinite(dt) && dt>0) ending+=dt;
        if (!visible || ending>=.55f) count=0;
    }
    template<class Emit> void draw(bool reduced,Emit emit) const {
        if (count) feedback.draw(cue,pieces,count,ending,reduced,emit);
    }
};

class Interaction {
    static constexpr int limit=24;
    static_assert(limit==Feedback::limit);
    Feedback feedback;
    bool engaged=false;
    std::array<Piece,limit> pieces{};
    const Art *art=nullptr;
    std::string ticket;
    bool down=false, submitted=false;
    float clock=0, hold=0, mx=0, my=0, startX=0, startY=0;
    static float clamp(float value) { return std::clamp(value,0.f,1.f); }

    int nearest(float x,float y) const {
        if (!art || submitted || down) return -1;
        float best=40;
        int found=-1;
        for (int i=0;i<art->count;++i) {
            const auto &p=pieces[i];
            const float distance=std::hypot(x-p.x,y-p.y);
            if (distance<best && p.progress<.95f) {
                best=distance;
                found=i;
            }
        }
        return found;
    }
  public:
    void clear() { *this=Interaction{}; }
    bool bind(const std::string &id,std::string_view type) {
        if (art && ticket==id && type==art->type) return true;
        clear();
        if (id.empty()) return false;
        for (auto &style:styles) if (style.type==type) art=&style;
        if (!art || art->count>limit) return false;
        ticket=id;
        for (int i=0;i<art->count;++i) {
            auto &p=pieces[i];
            p.phase=2.399963f*i;
            const float radius=art->count==1 ? 0.f :
                art->gesture==Gesture::Gather ? 68.f : 65*std::sqrt(float(i)/art->count);
            p.x=radius*std::cos(p.phase);
            p.y=radius*std::sin(p.phase)*.85f;
            if (art->gesture==Gesture::Guide) {
                p.x=-12.f*i;
                p.y=6*std::sin(float(i));
            }
        }
        return true;
    }
    bool hit(float x,float y) const { return nearest(x,y)>=0; }
    bool held() const { return down; }
    bool begin(float x,float y) {
        const auto i=nearest(x,y);
        if (i<0) return false;
        hold=0;
        down=true;
        engaged=true;
        startX=mx=x;
        startY=my=y;
        auto &p=pieces[i];
        p.grabbed=true;
        p.progress=clamp(p.progress+art->tap);
        feedback.record(i,p);
        return true;
    }
    void release() {
        hold=0;
        down=false;
        for (auto &p:pieces) p.grabbed=false;
    }
    void move(float x,float y) {
        if (!down || !std::isfinite(x) || !std::isfinite(y)) return;
        const float dx=x-mx,dy=y-my;
        const float length=std::hypot(dx,dy);
        if (length<.1f) return;
        if (std::hypot(x-startX,y-startY)>12) hold=0;
        // A sweep must hit the same particles even on a coarse touch stream.
        // Bound the work for a pointer leaving the window.
        const int steps=int(std::min(24.f,std::ceil(length/12.f)));
        for (int step=0;step<steps;++step) {
            const float sx=dx/steps, sy=dy/steps;
            const float tangent=std::abs(mx*sy-my*sx)/std::max(8.f,std::hypot(mx,my));
            mx+=sx;
            my+=sy;
            for (int i=0;i<art->count;++i) {
                auto &p=pieces[i];
                const float distance=std::hypot(p.x-mx,p.y-my);
                const float influence=clamp(1-distance/92);
                const float path=length/steps;
                switch (art->gesture) {
                case Gesture::Scatter: case Gesture::Brush: case Gesture::Rub:
                    p.progress=clamp(p.progress+influence*path/140);
                    p.x+=sx*influence*.35f;
                    p.y+=sy*influence*.35f;
                    break;
                case Gesture::Swirl:
                    p.progress=clamp(p.progress+tangent*influence/90);
                    break;
                case Gesture::Gather:
                    if (distance<36) p.grabbed=true;
                    if (p.grabbed) {p.x+=sx; p.y+=sy;}
                    break;
                case Gesture::Pull:
                    if (p.grabbed && std::hypot(mx-startX,my-startY)>14) {
                        p.progress=clamp(p.progress+path/42);
                        p.y-=path*.45f;
                    }
                    break;
                case Gesture::Guide:
                    if (!i) {
                        p.x+=sx; p.y+=sy;
                        if (std::hypot(p.x,p.y)>=125) for(auto &link:pieces) link.progress=1;
                    } else {
                        const auto &lead=pieces[i-1];
                        const float vx=p.x-lead.x, vy=p.y-lead.y;
                        const float k=12/std::max(12.f,std::hypot(vx,vy));
                        p.x=lead.x+vx*k; p.y=lead.y+vy*k;
                    }
                    break;
                default:break;
                }
                feedback.record(i,p);
            }
        }
        mx=x; my=y;
    }
    void update(float seconds,bool reducedMotion=false) {
        if (!art || submitted || !std::isfinite(seconds) || seconds<=0) return;
        const float dt=std::min(seconds,.1f);
        feedback.elapsed+=seconds;
        if (!reducedMotion) clock+=dt;
        if (down) hold+=dt;
        for(int i=0;i<art->count;++i) {
            auto &p=pieces[i];
            const float d=std::hypot(mx-p.x,my-p.y);
            if (down) {
                if ((art->gesture==Gesture::Collect || art->gesture==Gesture::Catch) && d<50)
                    p.progress=clamp(p.progress+dt*2.4f*(1-d/70));
                if (art->gesture==Gesture::Gather && p.grabbed &&
                    std::hypot(p.x,p.y)<(art->type=="raincloud"?55:38))
                    p.progress=clamp(p.progress+dt*2.5f);
                // The accessible hold works for every mode, even after the
                // nearest particle has been collected.
                if (hold>.2f && std::hypot(mx-startX,my-startY)<=12)
                    p.progress=clamp(p.progress+dt/1.5f);
            }
            feedback.record(i,p);
            if (!reducedMotion && !p.grabbed && art->frames>1 && art->gesture!=Gesture::Rub) {
                p.x+=dt*24*std::cos(clock*2+p.phase);
                p.y+=dt*14*std::sin(clock*3+p.phase);
            }
        }
    }
    float progress() const {
        if (!art) return 0;
        float sum=0;
        for(int i=0;i<art->count;++i) sum+=pieces[i].progress;
        return clamp(sum/(art->count*(art->cell<2?.7f:.72f)));
    }
    std::string takeCompletion() {
        if (!art || submitted || progress()<1) return {};
        submitted=true;
        release();
        return ticket;
    }
    unsigned modeBit() const { return art ? 1u<<unsigned(art->gesture) : 0u; }
    float hint(unsigned learned,bool reduced) const {
        const float t=feedback.elapsed;
        if (!art || engaged || reduced || (learned&modeBit()) || t<=2.3f || t>=4.f) return 1.f;
        return 1.f+.035f*std::sin((t-2.3f)*8.f);
    }
    bool isGatherTarget(int cell) const {
        return art && art->gesture==Gesture::Gather && (cell==53 || cell==34);
    }
    template<class Emit> void drawFeedback(bool reduced,Emit emit) const {
        if (art && !submitted) feedback.draw(cueFor(art->type),pieces,art->count,0,reduced,emit);
    }
    void snapshot(Afterglow &out) const {
        if (submitted && art) out={feedback,pieces,cueFor(art->type),art->count,.001f};
    }
    template<class Sprite> void draw(Sprite sprite) const {
        if (!art || submitted) return;
        if (art->gesture==Gesture::Gather) sprite(art->cell==52?53:34,0.f,0.f,36.f,1.f);
        for(int i=art->count-1;i>=0;--i) {
            const auto &p=pieces[i];
            if (p.progress>=1) continue;
            const int frame=art->gesture==Gesture::Guide && i ? 1 :
                int(clock*art->fps+i)%art->frames;
            const float y=p.y+std::sin(p.phase+clock*3)*2;
            sprite(art->cell+frame,p.x,y,float(art->size),1-p.progress);
        }
    }
};
} // namespace wild::hud::micro
