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
    int cell, count, size, frames, fps, goal; // Zero means a continuous gesture.
    std::string_view effect; // Local visual family, never a payment decision.
};
inline constexpr Art styles[]{
    {"seeds",Gesture::Collect,0,14,24,1,0,10,"M"},
    {"fireflies",Gesture::Collect,1,18,20,1,0,13,"D"},
    {"birds",Gesture::Scatter,2,7,36,4,9,5,"M"},
    {"butterflies",Gesture::Collect,8,9,32,4,7,7,"G"},
    {"beetle",Gesture::Catch,12,1,38,1,0,1,"M"},
    {"locusts",Gesture::Scatter,13,16,27,3,12,12,"G"},
    {"termites",Gesture::Brush,16,18,19,1,0,13,"M"},
    {"raincloud",Gesture::Gather,17,8,58,1,0,6,"W"},
    {"fire",Gesture::Rub,19,9,45,5,11,0,"M"},
    {"storm",Gesture::Rub,28,10,58,1,0,0,"W"},
    {"feather",Gesture::Catch,32,1,42,1,0,1,"D"},
    {"dew",Gesture::Catch,33,10,23,1,0,7,"W"},
    {"flower",Gesture::Hold,34,3,39,1,0,0,"G"},
    {"spirit",Gesture::Catch,35,1,43,1,0,1,"D"},
    {"goldenleaves",Gesture::Collect,36,12,28,1,0,9,"M"},
    {"star",Gesture::Catch,37,1,36,1,0,1,"D"},
    {"pollen",Gesture::Gather,38,18,18,1,0,13,"G"},
    {"rainbow",Gesture::Gather,39,15,21,1,0,11,"D"},
    {"rareseed",Gesture::Catch,40,1,39,1,0,1,"G"},
    {"weeds",Gesture::Pull,41,6,36,1,0,5,"G"},
    {"ants",Gesture::Brush,42,22,17,1,0,16,"M"},
    {"burrow",Gesture::Catch,44,4,34,1,0,3,"M"},
    {"dustdevil",Gesture::Swirl,45,14,42,1,0,0,"G"},
    {"fog",Gesture::Rub,46,7,74,1,0,0,"G"},
    {"pathleaves",Gesture::Brush,47,13,25,1,0,10,"M"},
    {"spores",Gesture::Scatter,48,19,20,1,0,14,"G"},
    {"debris",Gesture::Brush,49,10,27,1,0,7,"M"},
    {"web",Gesture::Rub,50,3,63,1,0,0,"G"},
    {"insects",Gesture::Scatter,51,22,16,1,0,16,"G"},
    {"grain",Gesture::Gather,52,14,22,1,0,10,"M"},
    {"snake",Gesture::Guide,54,9,23,1,0,0,"M"},
    {"thornseeds",Gesture::Brush,56,10,27,1,0,7,"G"},
    {"hail",Gesture::Brush,57,22,20,1,0,16,"W"},
    {"vortex",Gesture::Swirl,45,22,49,1,0,0,"D"},
    {"gust",Gesture::Brush,58,14,43,1,0,10,"G"},
    {"branch",Gesture::Brush,59,1,75,1,0,1,"M"},
    {"lightning",Gesture::Rub,25,5,62,3,10,0,"D"},
    {"heat",Gesture::Rub,61,7,63,1,0,0,"G"},
    {"fallingdebris",Gesture::Brush,60,9,30,1,0,7,"M"},
    {"smoke",Gesture::Rub,24,13,56,1,0,0,"G"}
};

struct Piece {
    float x=0, y=0, phase=0, progress=0;
    float homeX=0, homeY=0, grabY=0, vx=0, vy=0;
    int order=0;
    bool grabbed=false;
};

// Published as offsets so a camera resize cannot move the logical goal.
struct Point { float x=0, y=0; };

class Interaction {
    static constexpr int limit=Feedback::limit;
    static constexpr float tau=6.28318530718f;
    const Art *art=nullptr;
    std::string ticket;
    struct Stroke {
        std::array<Piece,limit> pieces{};
        Feedback feedback;
        float amount=0;
        int count=0;
    } state,prior;
    bool down=false, submitted=false, accessible=false, contacted=false;
    float clock=0, mx=0, my=0, startX=0, startY=0, angle=0, startTurn=0;
    int selected=-1;
    static float clamp(float v) noexcept {return std::clamp(v,0.f,1.f);}
    static float dist2(float x,float y) noexcept {return x*x+y*y;}
    int nearest(float x,float y) const {
        if (!art || submitted || down || progress()>=1 || !std::isfinite(x) || !std::isfinite(y)) return -1;
        if (!accessible && art->gesture==Gesture::Rub && dist2(x,y)<=64*64) return 0;
        if (!accessible && art->gesture==Gesture::Swirl && dist2(x,y)<=80*80) return 0;
        const float reach=std::max(24.f,.5f*art->size);
        // A repeated tap on the vanished centre cannot capture a neighbour.
        if(!accessible && art->gesture==Gesture::Catch)for(int i=0;i<art->count;i++){
            const auto &p=state.pieces[i];
            if(p.order && dist2(x-p.x,y-p.y)<6*6)return -1;
        }
        float best=reach*reach;
        int result=-1;
        for(int i=0;i<art->count;i++) {
            const auto &p=state.pieces[i];
            if(p.progress>=1 || (!accessible && art->gesture==Gesture::Guide && i)) continue;
            const float d=dist2(p.x-x,p.y-y);
            if(d<=best){result=i;best=d;}
        }
        return result;
    }
    void resolve(int i) {
        auto &p=state.pieces[i];
        if(p.order || state.count>=art->goal) return;
        p.progress=1;
        p.grabbed=false;
        p.order=++state.count;
        state.feedback.record(i,p);
    }
    void continuous(float value) {
        state.amount=value>=.999999f ? 1.f : clamp(value);
        for(int i=0;i<art->count;++i) {
            Piece &p=state.pieces[i];
            p.progress=state.amount;
            if(!accessible && art->gesture!=Gesture::Guide) state.feedback.record(i,p);
        }
    }
    void sample(float x,float y) {
        const float sx=x-mx,sy=y-my,length=std::hypot(sx,sy);
        if(!(length>0))return;
        const auto mode=art->gesture;
        if(mode==Gesture::Guide){
            auto &head=state.pieces[0];
            head.x+=sx;head.y+=sy;
            const float d=std::hypot(head.x,head.y);
            if(d>72) {head.x*=72/d;head.y*=72/d;}
            for(int i=1;i<art->count;++i) {
                auto &p=state.pieces[i];
                const auto &lead=state.pieces[i-1];
                const float dx=p.x-lead.x,dy=p.y-lead.y;
                const float k=10/std::max(10.f,std::hypot(dx,dy));
                p.x=lead.x+dx*k;p.y=lead.y+dy*k;
            }
            continuous(d/72.f);
        } else for(int i=0;i<art->count && state.count<art->goal;i++) {
            auto &p=state.pieces[i];
            if(p.order) continue;
            const float d=dist2(x-p.x,y-p.y);
            if(mode==Gesture::Collect) {
                if(d<=24*24) resolve(i);
            } else if(mode==Gesture::Brush || mode==Gesture::Scatter) {
                const float reach=std::max(24.f,.5f*art->size);
                if(dist2(mx-p.x,my-p.y)>reach*reach) continue;
                const float threshold=mode==Gesture::Scatter?24.f:art->type=="branch"?48.f:32.f;
                p.progress=clamp(p.progress+length/threshold);
                p.vx=sx/length;p.vy=sy/length;
                p.x=std::clamp(p.x+sx,-76.f,76.f);
                p.y=std::clamp(p.y+sy,-76.f,76.f);
                if(p.progress>=.99999f) resolve(i);
                else state.feedback.record(i,p);
            } else if(mode==Gesture::Gather) {
                if(!p.grabbed && d<=32*32) p.grabbed=true;
                if(p.grabbed){
                    p.x=std::clamp(x,-70.f,70.f);p.y=std::clamp(y,-70.f,70.f);
                    if(dist2(p.x,p.y)<=36*36)resolve(i);
                }
            } else if(mode==Gesture::Pull) {
                if(!p.grabbed && d<=22*22){p.grabbed=true;p.grabY=y;}
                if(p.grabbed) {
                    p.progress=clamp((p.grabY-y)/36.f);
                    p.y=p.homeY-std::min(p.progress*22,20.f);
                    if(p.progress>=.99999f)resolve(i);
                }
            }
        }
        mx=x; my=y;
    }
  public:
    void clear(){*this=Interaction{};}
    bool bind(const std::string &id,std::string_view type,bool hold=false) {
        if(art && id==ticket && art->type==type && accessible==hold)return true;
        clear();
        if(id.empty())return false;
        for(const auto &row:styles)if(row.type==type){art=&row;break;}
        if(!art || art->count>limit)return false;
        ticket=id;accessible=hold;
        for(int i=0;i<art->count;++i){
            auto &p=state.pieces[i];
            p.phase=2.399963f*i;
            const float radius=art->count==1 ? 0.f :
                art->gesture==Gesture::Gather ? (i%2?55.f:64.f) :
                art->gesture==Gesture::Swirl ? 46.f+11*std::sin(p.phase*2) :
                (art->size>=45?40.f:59.f)*std::sqrt(float(i)/art->count);
            p.x=radius*std::cos(p.phase);p.y=radius*std::sin(p.phase)*.85f;
            if(art->gesture==Gesture::Guide){p.x=-7.f*i;p.y=8*std::sin(.85f*i);}
            p.homeX=p.x;p.homeY=p.y;
        }
        return true;
    }
    bool hit(float x,float y) const {return nearest(x,y)>=0;}
    bool held() const {return down;}
    bool touched() const {return contacted;}
    bool pending() const {return submitted;}
    bool begin(float x,float y){
        const int i=nearest(x,y);
        if(i<0)return false;
        prior=state;
        contacted=down=true;
        selected=i;
        startX=mx=x;startY=my=y;
        auto &p=state.pieces[i];
        p.grabbed=true;p.grabY=y;
        angle=0;startTurn=state.amount;
        if(!accessible&&(art->gesture==Gesture::Catch||art->gesture==Gesture::Collect))resolve(i);
        return true;
    }
    void release(){
        if(!down)return;
        down=false;selected=-1;
        for(auto &p:state.pieces){
            p.grabbed=false;
            if(art->gesture==Gesture::Pull&&!accessible&&!p.order){
                p.progress=0;p.y=p.homeY;
            }
        }
    }
    void cancel(){
        if(down&&!submitted&&progress()>=1)state=prior;
        release();
    }
    void move(float x,float y) {
        if(!down || !std::isfinite(x) || !std::isfinite(y) || progress()>=1)return;
        x=std::clamp(x,-256.f,256.f);y=std::clamp(y,-256.f,256.f);
        const float dx=x-mx,dy=y-my,length=std::hypot(dx,dy);
        if(length<.1f)return;
        if(accessible||art->gesture==Gesture::Hold){mx=x;my=y;return;}
        if(art->gesture==Gesture::Rub){
            // Clip the segment against the disc before counting travel.
            // A sparse drag crossing the whole field contributes exactly
            // one chord, regardless of timestamp spacing.
            const float ux=dx/length,uy=dy/length;
            const float along=-(mx*ux+my*uy),perp=mx*uy-my*ux;
            if(std::abs(perp)<64){
                const float extent=std::sqrt(64.f*64.f-perp*perp);
                const float inside=std::min(length,along+extent)-std::max(0.f,along-extent);
                if(inside>0)continuous(state.amount+inside/160.f);
            }
            mx=x;my=y;return;
        }
        if(art->gesture==Gesture::Swirl){
            // A chord through the central hole has no unambiguous winding.
            if(length<2)return;
            const float a=dist2(mx,my),b=dist2(x,y);
            const float t=clamp(-(mx*dx+my*dy)/(length*length));
            if(a<=80*80 && b<=80*80 && dist2(mx+dx*t,my+dy*t)>=18*18){
                angle+=std::atan2(mx*y-my*x,mx*x+my*y);
                continuous(startTurn+std::abs(angle)/tau);
                if(state.amount>=.99999f)continuous(1);
            }
            mx=x;my=y;return;
        }
        const int n=std::min(160,int(std::ceil(length/5.f)));
        const float ox=mx,oy=my;
        for(int k=1;k<=n && progress()<1;k++)sample(ox+dx*k/n,oy+dy*k/n);
    }
    void update(float seconds,bool reduced=false){
        if(!art || submitted || !(seconds>0 && std::isfinite(seconds)))return;
        state.feedback.elapsed+=seconds;
        if(!reduced)clock+=seconds;
        if(!down || progress()>=1)return;
        if(accessible || art->gesture==Gesture::Hold){
            const auto &p=state.pieces[selected];
            const bool inside=accessible?dist2(mx-startX,my-startY)<=16*16:dist2(mx-p.x,my-p.y)<=26*26;
            if(inside) {
                continuous(state.amount+seconds/1.2f);
                if(state.amount>=.999999f)continuous(1);
            }
        }
    }
    int total() const {return art && !accessible?art->goal:0;}
    int done() const {return state.count;}
    float progress() const {return total()?clamp(float(done())/total()):state.amount;}
    std::string takeCompletion(){
        if(!art||submitted||progress()<1)return {};
        submitted=true;release();return ticket;
    }
    Point piece() const {
        if(!art)return {};
        if(down&&selected>=0)return {state.pieces[selected].x,state.pieces[selected].y};
        for(int i=0;i<art->count;++i)if(!state.pieces[i].order)return {state.pieces[i].x,state.pieces[i].y};
        return {};
    }
    Point goal() const {
        const auto p=piece();
        if(!art||accessible)return p;
        switch(art->gesture){
            case Gesture::Guide:return {72,0};
            case Gesture::Pull:return {p.x,p.y-36};
            case Gesture::Brush:case Gesture::Scatter:return {p.x+(p.x<=0?48.f:-48.f),p.y};
            case Gesture::Collect:
                for(int i=art->count-1;i>=0;--i)if(!state.pieces[i].order)return {state.pieces[i].x,state.pieces[i].y};
                return p;
            case Gesture::Catch:case Gesture::Hold:return p;
            default:return {};
        }
    }
    template<class Emit>void drawFeedback(bool reduced,Emit emit) const {
        if(!art||submitted||reduced||accessible)return;
        state.feedback.draw(cueFor(art->type),state.pieces,art->count,0,false,emit);
    }
    template<class Sprite>void draw(Sprite sprite) const {
        if(!art || submitted)return;
        if(art->gesture==Gesture::Gather)sprite(art->cell==52?53:art->type=="raincloud"?33:34,0.f,0.f,36.f,1.f);
        for(int i=art->count-1;i>=0;--i){
            const auto &p=state.pieces[i];
            if(p.order)continue;
            const int frame=art->gesture==Gesture::Guide&&i?1:int(clock*art->fps+i)%art->frames;
            const float scale=accessible?1.f:art->gesture==Gesture::Hold?.74f+.46f*p.progress:
                (art->gesture==Gesture::Rub||art->gesture==Gesture::Swirl)?1.f-.5f*p.progress:1.f;
            const float alpha=accessible?1.f:art->gesture==Gesture::Rub||art->gesture==Gesture::Swirl?1.f-.8f*p.progress:1.f;
            sprite(art->cell+frame,p.x,p.y,float(art->size)*scale,alpha);
        }
    }
    const Art *style()const{return art;}
    const auto &pieces()const{return state.pieces;}
    const Feedback &feedback()const{return state.feedback;}
};
} // namespace wild::hud::micro
