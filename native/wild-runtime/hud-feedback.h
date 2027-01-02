#pragma once
#include "hud-header.h"
#include "hud-atmosphere.h"
#include "spell-overlay.h"
#include "world-camera.h"
#include <json.hpp>
#include <array>
#include <chrono>
#include <cmath>
#include <string>

namespace wild {
// Presentation time in milliseconds. One instance per world, never serialized.
// Front ends feed the confirmed command channel, not the coalesced scene stream.
class HudFeedback {
    enum class Layer { none, nightfall, dawn, raid, critical, victory, defeat };
    static int priority(Layer l) { return l == Layer::defeat ? int(Layer::victory) : int(l); }
    static int duration(Layer l) { return l == Layer::critical ? 2000 : priority(l) == 5 ? 3000 : 2500; }
    Layer active = Layer::none, pending = Layer::none;
    double start = 0, deadline = 0, lastCritical = -1000;
    int night = 0, waitingNight = 0;
    double dawnBy = 0, dawnAt = -2000;
    double shakeAt = -301;
    float shakeSize = 0;
    struct Ring {
        double at = -380;
        float x = 0, y = 0, z = 0;
        bool crop = false;
    };
    std::array<Ring,4> rings{};
    unsigned nextRing = 0;
    struct Amount {
        std::string queued, shown;
        double at = -1000;
        // The wire carries exact decimal digits. An interval can contain
        // several unrelated transactions, including both signs.
        static void add(std::string &sum, const std::string &digits) {
            if (sum.size() < digits.size()) sum.insert(0,digits.size()-sum.size(),'0');
            int carry = 0;
            auto p = digits.rbegin();
            for (auto i=sum.rbegin(); i!=sum.rend(); ++i) {
                int n = *i-'0' + carry;
                if (p!=digits.rend()) n += *p++-'0';
                *i = char('0' + n%10);
                carry = n/10;
            }
            if (carry) sum.insert(sum.begin(),'1');
        }
    };
    Amount amounts[2];
    double flushAt = -1;
    double time = 0;
    bool hidden = true, reduced = false;

    void request(Layer layer, double now) {
        if (layer==Layer::critical) {
            if (now-lastCritical<1000) return;
            lastCritical=now;
        }
        if (active!=Layer::none && now>=start+duration(active)) active=Layer::none;
        if (priority(active)>=priority(layer) || (now<=deadline && priority(pending)>priority(layer))) return;
        pending=layer;
        deadline=now+5000;
    }
    static float smooth(float x) {
        x=std::clamp(x,0.f,1.f);
        return x*x*(3-2*x);
    }
    static uint32_t alpha(uint32_t color,float opacity) {
        return (color & 0xffffff00u) | uint32_t(std::clamp(opacity,0.f,1.f)*255+.5f);
    }
  public:
    static double clockMs() {
        return std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count();
    }
    void accept(const nlohmann::json &facts, render::SpellOverlay &spells, double now=clockMs()) {
        if (facts.contains("spell"))
            spells.confirm(facts.at("spell").get_ref<const std::string &>(), now/1000.);
        accept(facts,now);
    }
    // Only one full-screen effect. Danger, dawn and results outrank magic,
    // which in turn replaces the nightfall border. Keep other HUD cues.
    template<class UI>
    void drawSpells(UI &ui,render::SpellOverlay &spells,int w,int h,bool blocked) {
        if (priority(active)>priority(Layer::nightfall)) {
            spells.interrupt();
            return;
        }
        spells.draw(ui,w,h,blocked,time/1000.);
        if (spells.animating()) active=Layer::none;
    }
    void accept(const nlohmann::json &facts, double now=clockMs()) {
        if (facts.contains("nightfall")) request(Layer::nightfall,now);
        if (facts.contains("raid")) request(Layer::raid,now);
        if (facts.contains("critical")) request(Layer::critical,now);
        if (facts.contains("victory")) request(Layer::victory,now);
        if (facts.contains("defeat")) request(Layer::defeat,now);
        if (facts.contains("dawn")) {
            waitingNight=facts.at("dawn");
            dawnBy=now+12000;
        }
        if (facts.contains("collapse") && now-shakeAt>300) {
            shakeSize=facts.at("collapse")==true ? .05f : .025f;
            shakeAt=now;
        }
        if (facts.contains("ring")) {
            const auto &p=facts.at("ring");
            rings[nextRing++ % rings.size()]={now,p.at(0),p.at(1),p.at(2),p.at(3)};
        }
        if (facts.contains("payments")) for (const auto &v : facts.at("payments")) {
            const auto &text=v.get_ref<const std::string &>();
            const bool debit=!text.empty() && text[0]=='-';
            const auto digits=text.substr(debit?1:0);
            if (digits.empty() || digits[0]=='0' || digits.find_first_not_of("0123456789")!=std::string::npos) continue;
            Amount::add(amounts[debit].queued,digits);
            if (flushAt<0) flushAt=now+120;
        }
    }
    // Returns a displacement for the draw camera only. Cancel, rather than
    // resuming a partial shake, when a gesture or automatic path takes over.
    float update(bool blocked,bool busy,bool quiet,bool notices=false,double now=clockMs()) {
        time=now;
        hidden=blocked;
        reduced=quiet;
        if (now>dawnBy) waitingNight=0;
        if (waitingNight && !blocked && !notices) {
            night=waitingNight;
            waitingNight=0;
            dawnAt=now;
            request(Layer::dawn,now);
        }
        if (now>=start+duration(active) || (blocked && priority(active)<5)) active=Layer::none;
        if (now>deadline) pending=Layer::none;
        if (pending!=Layer::none && (!blocked || priority(pending)==5)) {
            active=pending;
            pending=Layer::none;
            start=now;
        }
        for (int i=0;i<2;++i) {
            auto &a=amounts[i];
            if (now>=a.at+(i?800:950)) a.shown.clear();
            if (flushAt>=0 && now>=flushAt && !a.queued.empty()) {
                if (a.shown.empty()) a.at=now;
                Amount::add(a.shown,a.queued);
                a.queued.clear();
            }
        }
        if (now>=flushAt) flushAt=-1;
        if (blocked || busy || reduced) shakeSize=0;
        const double left=130-(time-shakeAt);
        return left>0 ? float(shakeSize*std::sin(left*.11)*left/130) : 0.f;
    }
    bool animating() const {
        if (active!=Layer::none) return true;
        if (hidden) return false;
        if (flushAt>=0 || !amounts[0].shown.empty() || !amounts[1].shown.empty() ||
            time-dawnAt<1900 || (shakeSize && time-shakeAt<130)) return true;
        for (const auto &ring:rings) if (time-ring.at<380) return true;
        return false;
    }
    template<class UI,class Camera>
    void draw(UI &ui,const Camera &cam,int w,int h,bool english) const {
        if (active!=Layer::none) {
            static const char *names[]={"","hud-nightfall","hud-dawn","hud-raid-edge",
                                        "hud-critical","hud-victory","hud-defeat"};
            const float p=float((time-start)/duration(active));
            const float opacity=2*smooth(p/(reduced?.22f:.105f))*(1-smooth((p-.56f)/.44f));
            const float zoom=reduced?1.f:1.04f+.025f*std::sin(p*3.14159265f);
            const float shift=reduced?0.f:.008f*std::sin(p*2.4f);
            ui.sprite(names[int(active)],w*(.5f-.5f*zoom+shift),h*(1-zoom)*.5f,w*zoom,h*zoom,
                      alpha(0xffffffff,opacity));
            if(!reduced && opacity>.001f){
                hud::Atmosphere art(ui.vertices,ui.whiteVertex(),float(w),float(h),p,opacity);
                switch(active){
                    case Layer::nightfall: art.night();break;
                    case Layer::dawn: case Layer::victory: art.gold(active==Layer::victory);break;
                    case Layer::raid: case Layer::critical: art.danger(active==Layer::critical);break;
                    case Layer::defeat: art.defeat();break;
                    case Layer::none: break;
                }
            }
        }
        if (hidden) return;
        bool projected=false;
        float vp[16];
        const auto header=hudHeaderLayout(w,h);
        const float s=std::clamp(header.scale,.72f,1.65f);
        for (const auto &ring:rings) {
            const float p=float((time-ring.at)/380);
            if (p<0 || p>=1) continue;
            if (!projected) {
                WorldScene scene{};
                if (!worldView(cam.x,cam.y,cam.z,cam.yaw,cam.pitch,cam.distance,w,h,scene,vp)) break;
                projected=true;
            }
            float u,v;
            if (!worldNdc(vp,ring.x,ring.y,ring.z,u,v) || std::abs(u)>1 || std::abs(v)>1) continue;
            const float r=36*s*(reduced ? 1 : (1+2*p)/3);
            ui.sprite("hud-confirm",(u+1)*w*.5f-r,(1-v)*h*.5f-r*.5f,2*r,r,
                      alpha(ring.crop?0xddeba6ff:0xeed28dff,1-p));
        }
        for (int i=0;i<2;++i) {
            const auto &a=amounts[i];
            if (a.shown.empty()) continue;
            const float p=float((time-a.at)/(i?800:950));
            const float fade=std::min(p*7,(1-p)*5);
            std::string label=a.shown;
            if (label.size()>size_t(english?3:4))
                for (int pos=int(label.size())-3;pos>0;pos-=3) label.insert(pos,1,english?',':'.');
            label.insert(label.begin(),i?'-':'+');
            const float x=header.moneyX()+78*header.scale;
            const float y=header.bottom()+(36+30*i-(reduced?0:30*p))*s;
            ui.text(label,x+1,y+2,22*s,175*s,alpha(0x342717ff,fade));
            ui.text(label,x,y,22*s,175*s,alpha(i?0xedaa8cff:0xf8df98ff,fade));
        }
        if (time-dawnAt<1900) {
            const bool milestone=night==10 || night==25 || night==50 || night==75 || night==100;
            const auto label=(milestone?"* ":"") + std::string(english?"Night ":"Noche ") +
                             std::to_string(night) + (english?" survived":" superada");
            const float width=std::min(w-24.f,340*s);
            const float y=header.bottom()+14*s;
            ui.sprite("notice",(w-width)/2,y,width,46*s);
            ui.text(label,w*.5f,y+23*s,21*s,width-24,0xffe6b5ff);
        }
    }
};
} // namespace wild
