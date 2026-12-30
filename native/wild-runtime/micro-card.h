#pragma once
#include "micro-text.h"
#include "hud-player.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <string_view>

namespace wild::hud::micro {
struct CardView {
    std::string_view type;
    float x=0,y=0,width=0,height=0;
    bool english=false,reduced=false,hold=false;
    float progress=0;
    int done=0,total=0;
    float remaining=0,duration=0;
    int amount=0;
    CardPhase phase=CardPhase::Offer;
    float pieceX=0,pieceY=0,goalX=0,goalY=0;
    int value=-1;
    std::string_view effect;
    bool extra=false;
};

class Card {
  public:
    struct Box {
        float x=0,y=0,w=0,h=0;
        bool hit(float u,float v) const {return u>=x&&u<x+w&&v>=y&&v<y+h;}
        float cx() const {return x+w*.5f;}
        float cy() const {return y+h*.5f;}
        bool apart(Box b) const {return x+w+4<=b.x||b.x+b.w+4<=x||y+h+4<=b.y||b.y+b.h+4<=y;}
    };
    static Box safe(float w,float h) {
        if(w<240||h<200)return {};
        const auto bar=hudHeaderLayout(int(w),int(h));
        const float side=h>w*1.08f?std::clamp(w*.20f,60.f,82.f):std::max(96.f,172*bar.scale);
        const float top=bar.bottom()+9, bottom=playerRect(int(w),int(h),11).y-6;
        return {6,top,w-side-bar.margin()-12,bottom-top};
    }
    static Box layout(float x,float y,float w,float h) {
        const auto area=safe(w,h);
        const float left=area.x,right=left+area.w,top=area.y,bottom=top+area.h;
        if(!(x>=left+78&&x<=right-78&&y>=top+78&&y<=bottom-78))return {};
        const bool narrow=h>w&&area.w<360;
        const float width=std::min(area.w,392.f),height=narrow?84.f:62.f;
        const float start=std::clamp(x-width*.5f,left,std::max(left,right-width));
        if(y-86-height>=top)return {start,y-86-height,width,height};
        if(y+86+height<=bottom)return {start,y+86,width,height};
        const bool before=x-left>=right-x;
        const float span=std::min(364.f,(before?x-left:right-x)-84);
        if(span>=214)return {before?x-84-span:x+84,y-31,span,62};
        return {};
    }
    static bool fits(float x,float y,float width,float height) {return layout(x,y,width,height).w>0;}
    // Keep the entire gesture radius clear of the HUD. A nearby anchor
    // may use the nearest safe centre, shared by drawing and pointer input.
    static bool locate(float x,float &y,float w,float h) {
        const auto area=safe(w,h);
        if(area.w<156 || area.h<156 || !std::isfinite(x) || !std::isfinite(y))return false;
        const float v=std::clamp(y,area.y+78,area.y+area.h-78);
        if(std::abs(v-y)>24 || !fits(x,v,w,h))return false;
        y=v;
        return true;
    }
    void reset(){const bool chosen=accepted;*this=Card{};accepted=chosen;}
    void phase(CardPhase next){
        if(next==state)return;
        state=next;age=0;stall=0;retry=-1;
    }
    bool finished() const {
        switch(state){
        case CardPhase::Offer:case CardPhase::Pending:return false;
        case CardPhase::Success:return age>=1.8f;
        case CardPhase::Silent:return age>=.35f;
        case CardPhase::Interrupted:return true;
        default:return age>=1.4f;
        }
    }
    void frame(float dt,bool active,bool reduced,bool contact,bool held,float progress){
        (void)reduced;
        visible=active;
        if(!active){promptCancel();return;}
        if(!(dt>=0&&std::isfinite(dt)))return;
        age+=dt;
        if(showChoice&&finished()&&!pressed){
            choiceAge+=dt;
            if(choiceAge>=8)showChoice=false;
        }
        if(state!=CardPhase::Offer)return;
        if(contact||held||progress>0)touched=true;
        if(progress>lastProgress+.0001f){
            stall=0;retry=-1;lastProgress=progress;
        }else if(held){
            stall+=dt;
            if(stall>=.7f&&retry<0)retry=age;
        }else stall=0;
        if(retry>=0&&age-retry>1.15f){retry=-1;stall=0;}
    }
    bool correcting() const {return retry>=0;}
    bool waitingDot() const {return state==CardPhase::Pending&&age>=.2f;}
    // The suggestion lives beyond the result. It never arms itself by default.
    void resize(float w,float h){
        if(w!=width||h!=height)promptCancel();
        width=w;height=h;
    }
    void suggest(bool english,float w,float h){
        resize(w,h);promptCancel();showChoice=true;choiceAge=0;choiceEnglish=english;
    }
    bool promptVisible() const {return showChoice&&visible&&finished()&&choiceBox().w>0;}
    bool promptHeld() const {return pressed!=0;}
    bool promptHit(float x,float y) const {return choice(x,y)!=0;}
    bool promptBegin(float x,float y){
        if(pressed)return false;
        pressed=over=choice(x,y);return pressed!=0;
    }
    void promptMove(float x,float y){if(pressed)over=choice(x,y);}
    void promptCancel(){pressed=over=0;}
    void promptRelease(){
        if(promptVisible()&&pressed&&over==pressed){
            accepted=pressed==1;showChoice=false;
        }
        promptCancel();
    }
    bool takeHoldChoice(){const bool yes=accepted;accepted=false;return yes;}
    Box choiceBox() const {
        const auto a=safe(width,height);
        if(a.w<202||a.h<96)return {};
        const float w=std::min(a.w,356.f);
        return {a.cx()-w/2,a.y,w,96};
    }
    Box button(int id) const {
        const auto b=choiceBox();
        if(!b.w)return {};
        const float w=(b.w-26)*.385f;
        return id==1?Box{b.x+10,b.y+36,w,50}:Box{b.x+16+w,b.y+36,b.w-26-w,50};
    }
    template<class UI>void drawPrompt(UI &ui) const {
        if(!promptVisible())return;
        const auto b=choiceBox();
        ui.sprite("notice",b.x,b.y,b.w,b.h,0xffffffff);
        static const Phrase question{prompt(false),prompt(true)},keep{keepLabel(false),keepLabel(true)};
        ui.text(question(choiceEnglish),b.cx(),b.y+21,17,b.w-42,0xffe6b5ff);
        for(int i=1;i<=2;i++){
            const auto r=button(i);
            ui.sprite(i==1?"primary":"button",r.x,r.y,r.w,r.h,pressed==i&&over==i?0xffdfa0ff:0xffffffff);
            ui.text(i==1?readyLabel(choiceEnglish):keep(choiceEnglish),r.cx(),r.cy(),16,r.w-16,0xffffffff);
        }
    }
  private:
    CardPhase state=CardPhase::Offer;
    float age=0,stall=0,lastProgress=0,retry=-1,choiceAge=0,width=0,height=0;
    bool touched=false,visible=true,showChoice=false,accepted=false,choiceEnglish=false;
    int pressed=0,over=0;
    int choice(float x,float y) const {
        return !promptVisible()?0:button(1).hit(x,y)?1:button(2).hit(x,y)?2:0;
    }
    static float unit(float k){return std::clamp(k,0.f,1.f);}
    static uint32_t alpha(uint32_t color,float a){return (color&0xffffff00u)|uint32_t(unit(a)*(color&255));}
    static const char *icon(std::string_view f){
        return f=="D"?"hud-energy":f=="W"?"micro33":f=="G"?"juice-growth":"hud-coin";
    }
    struct Pt {float x=0,y=0;};
    static Pt radial(int i){
        static const auto offsets=[]{
            std::array<Pt,96> a{};
            for(int j=0;j<96;j++)a[j]={std::sin(.06544984695f*j),-std::cos(.06544984695f*j)};
            return a;
        }();
        return offsets[i%96];
    }
    template<class UI>static void dot(UI &ui,float x,float y,float s,uint32_t color){
        ui.sprite("white",x-s*.5f,y-s*.5f,s,s,color);
    }
    template<class UI>static void arc(UI &ui,float x,float y,float r,float progress,float size,uint32_t color){
        const int n=int(std::ceil(96*unit(progress)));
        for(int i=0;i<n;++i){
            const auto d=radial(i);
            dot(ui,x+r*d.x,y+r*d.y,size,color);
        }
    }
    template<class UI>static void link(UI &ui,Box b,float x,float y,float a){
        const float dx=b.cx()-x,dy=b.cy()-y,d=std::hypot(dx,dy);
        if(d<=75)return;
        for(float t=74;t<d;t+=5){
            const float px=x+t*dx/d,py=y+t*dy/d;
            if(b.hit(px,py))break;
            dot(ui,px,py,2.4f,alpha(0xffda8bff,a));
        }
    }
    // A compact pointing hand drawn with the existing atlas, tip at (x,y).
    template<class UI>static void hand(UI &ui,float x,float y,float a){
        constexpr int shape[][4]={{-2,0,5,17},{4,8,4,11},{9,10,4,10},{14,12,4,9},
                                  {-2,14,20,10},{0,24,16,3},{2,27,12,4},{-7,14,5,5},{-5,18,6,4},{-3,21,5,3}};
        for(int n:{1,0})for(const auto &q:shape)
            ui.sprite("white",x+q[0]-n,y+q[1]-n,float(q[2]+2*n),float(q[3]+2*n),alpha(n?0x351e10bd:0xffefc6d6,a));
    }
    static Pt trace(HintPath path,float t,const CardView &v){
        const float u=unit(t),wave=std::sin(u*12.56637f);
        const float x=std::clamp(v.pieceX,-46.f,46.f),y=std::clamp(v.pieceY,-42.f,39.f);
        switch(path){
        case HintPath::Gather:return {x+(v.goalX-x)*u,y+(v.goalY-y)*u};
        case HintPath::Pull:return {x,y-41*u};
        case HintPath::Swirl:return {34*std::sin(6.283185f*u),-34*std::cos(6.283185f*u)};
        case HintPath::Rub:return {26*wave,12-24*u};
        case HintPath::Guide:return {x+((x<0?-75.f:75.f)-x)*u,y*(1-u)};
        case HintPath::Catch:return {x,y-7*std::abs(wave)};
        case HintPath::Hold:return {x,y};
        case HintPath::Scatter:return {x+(x<0?-40:40)*u,y-12*u};
        case HintPath::Brush:return {x-27+54*u,y};
        case HintPath::Collect:return {x-18+47*u,y+9*wave};
        }
        return {};
    }
    template<class UI>void demonstrate(UI &ui,const CardView &v,HintPath path,float a) const {
        const float start=retry>=0?retry:touched?-10.f:age>=3.5f?3.5f:1.2f;
        const float t=age-start;
        if(t<0||t>=1.05f)return;
        if(v.hold)path=HintPath::Hold;
        const auto mark=[&](float f){
            const auto p=trace(path,f,v);
            return Pt{v.x+std::clamp(p.x,-70.f,68.f),v.y+std::clamp(p.y,-69.f,45.f)};
        };
        const auto end=mark(1);
        for(int i=0;i<12;i++){
            const auto p=mark(i/12.f);
            if(i==0||!(path==HintPath::Catch||path==HintPath::Hold))
                dot(ui,p.x,p.y,3,alpha(0xfff1b1e6,a));
        }
        const float u=v.reduced?1.f:unit(t/.84f);
        const auto p=mark(u);
        const float opacity=a*(v.reduced?1.f:unit((1.05f-t)/.16f));
        ui.sprite("seed-light",end.x-11,end.y-11,22,22,alpha(0xffda88ff,opacity));
        hand(ui,p.x,p.y,opacity);
    }
    template<class UI>void payout(UI &ui,const CardView &v,std::string_view f,float a) const {
        const auto bar=hudHeaderLayout(int(v.width),int(v.height));
        const auto player=playerRect(int(v.width),int(v.height),11);
        const bool coin=f=="M",top=bar.meter();
        if(!coin&&f!="D"){
            const float s=34+(v.reduced?0.f:8.f*(1-unit(age/.45f)));
            ui.sprite("seed-light",v.x-s,v.y-s,2*s,2*s,alpha(0xffefb8dd,a));
            ui.sprite(icon(f),v.x-s/2,v.y-s/2,s,s,alpha(0xffffffff,a));
            return;
        }
        const float edge=std::min(std::max(96.f,150*bar.scale),(player.x-24)*.5f);
        const float x=coin?bar.moneyX()+27*bar.scale:top?bar.energyX()+26*bar.scale:player.x-edge*.5f-7-(v.extra?edge+7:0);
        const float y=coin||top?bar.center():player.y+player.h*.5f;
        const float t=unit(age/.58f),u=t*t*(3-2*t);
        if(!v.reduced&&t<1){
            const float px=v.x+(x-v.x)*u,py=v.y+(y-v.y)*u-28*u*(1-u);
            ui.sprite(icon(f),px-13,py-13,26,26,alpha(0xffffffff,a));
        }else{
            ui.sprite("seed-light",x-21,y-21,42,42,alpha(0xffd679b0,a));
            if(coin){
                const float cy=bar.bottom()+13;
                ui.sprite("notice",x-52,cy-13,104,27,alpha(0xffffffff,a));
                ui.text(benefit(f,true)(v.english),x,cy,14,79,alpha(0xffffbaff,a));
            }
        }
    }
  public:
    template<class UI>void draw(UI &ui,const CardView &v) const {
        if(!visible||finished()||v.phase==CardPhase::Interrupted)return;
        const auto *text=cardText(v.type);
        if(!text)return;
        const auto f=v.effect.empty()?text->effect:v.effect;
        const bool ok=v.phase==CardPhase::Success,pending=v.phase==CardPhase::Pending;
        const bool offer=v.phase==CardPhase::Offer||v.phase==CardPhase::Silent;
        const bool exit=!offer&&!ok&&!pending;
        // An unknown receipt must not be interpreted as a monetary reward.
        if(!exit&&(f!=text->effect||(v.phase!=CardPhase::Silent&&v.amount!=(f=="G"?5:1))))return;
        auto b=layout(v.x,v.y,v.width,v.height);
        if(!b.w)return;
        const float a=v.phase==CardPhase::Silent?unit(1-age/.35f):offer?unit(age/.18f):
                      ok?unit((1.8f-age)/.22f):exit?unit((1.4f-age)/.18f):1.f;
        const auto white=alpha(0xffffffff,a),gold=alpha(0xffd384ff,a),ivory=alpha(0xffefcaff,a);
        const bool en=v.english;
        link(ui,b,v.x,v.y,a);
        if(offer||pending){
            const bool urgent=offer&&v.remaining<=2&&v.remaining>0;
            const float ratio=pending?1:unit(v.remaining/std::max(.01f,v.duration));
            arc(ui,v.x,v.y,69,ratio,urgent?5.f:2.7f,urgent?white:gold);
            if(urgent){
                ui.sprite("notice",v.x-15,v.y-78,30,22,white);
                ui.text(v.remaining>1?"2":"1",v.x,v.y-68,16,17,white);
            }
            if(v.hold||v.total<=1){
                if(v.progress>0)arc(ui,v.x,v.y,61,v.progress,4,alpha(0x9effcfff,a));
            }else{
                const auto n=std::clamp(v.done,0,v.total);
                ui.sprite("notice",v.x-26,v.y+51,52,25,white);
                ui.text(std::to_string(n)+"/"+std::to_string(v.total),v.x,v.y+63,15,37,white);
            }
            if(offer&&v.phase!=CardPhase::Silent){
                demonstrate(ui,v,text->path,a);
            }
            if(pending&&waitingDot()){
                const float s=v.reduced?10:10+3*std::sin(age*8);
                ui.sprite("seed-light",v.x-s,v.y-s,2*s,2*s,white);
                dot(ui,v.x,v.y,4,white);
            }
        }
        if(ok)payout(ui,v,f,a);
        ui.sprite("notice",b.x,b.y,b.w,b.h,white);
        if(exit){
            ui.text(exitText(v.phase)(en),b.cx(),b.cy()-12,18,b.w-38,white);
            ui.text(noPenalty(en),b.cx(),b.cy()+10,16,b.w-38,gold);
            return;
        }
        const auto &reward=benefit(f,ok)(en);
        if(ok){
            ui.text(text->success(en),b.cx(),b.cy()-13,20,b.w-34,white);
            const bool awake=f=="D"&&v.value>=0;
            const float room=b.w-54-(awake?78.f:0.f),cx=b.cx()-(awake?39.f:0.f);
            const float rw=std::min(room,10.f*float(reward.size())+10);
            ui.sprite(icon(f),cx-rw/2-14,b.cy()-1,22,22,white);
            ui.text(reward,cx+10,b.cy()+10,17,rw-4,gold);
            if(awake){
                const float x=b.x+b.w-54;
                ui.text(std::to_string(v.value)+"/100",x,b.cy()+9,16,64,white);
                if(v.value>=100)ui.sprite("focus",x-36,b.cy()-4,72,26,white);
            }
            return;
        }
        const bool narrow=b.h>66;
        const float first=b.y+17,bottom=b.y+b.h-20;
        const float rw=std::min(b.w*.46f,10.f*float(reward.size())+27);
        const float area=narrow?b.w-36:b.w-rw-34;
        ui.text(text->title(en),narrow?b.cx():b.x+17+area/2,first,19,area,white);
        const float rx=narrow?b.cx()-rw/2:b.x+b.w-16-rw,ry=narrow?b.cy()-2:first;
        ui.sprite(icon(f),rx,ry-11,22,22,white);
        ui.text(reward,rx+rw/2+12,ry,16,rw-24,gold);
        const auto &instruction=pending&&waitingDot()?confirming:v.hold?holdInstruction:text->instruction;
        if(correcting()&&!pending)ui.sprite("focus",b.x+12,bottom-12,b.w-24,24,white);
        ui.text(instruction(en),b.cx(),bottom,17,b.w-38,correcting()?gold:ivory);
    }
};
} // namespace wild::hud::micro
