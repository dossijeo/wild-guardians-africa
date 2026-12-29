#include "micro-response.h"
#include "micro-text.h"
#include "campaign/micro-catalog.h"
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <set>
#include <utility>

namespace {
using namespace wild::hud::micro;
namespace authority=wild::campaign::micro;
void require(bool ok,const char *label) {if(!ok)throw std::runtime_error(label);}
void near(float a,float b,const char *why){require(std::abs(a-b)<.0001f,why);}
struct Ink {
    int calls=0;
    void sprite(const char *id,float x,float y,float w,float h,std::uint32_t color){
        require(id&&*id&&std::isfinite(x)&&std::isfinite(y)&&w>0&&h>0&&(color&255),"invalid sprite");
        ++calls;
    }
};
void trace(Interaction &g,const Art &style){
    for(int pass=0;pass<style.count+1&&g.progress()<1;++pass){
        auto p=g.piece();
        if(style.gesture==Gesture::Swirl)p={48,0};
        require(g.hit(p.x,p.y)&&g.begin(p.x,p.y)&&!g.begin(p.x,p.y),"capture");
        switch(style.gesture){
        case Gesture::Collect:case Gesture::Catch:break;
        case Gesture::Brush:case Gesture::Scatter:g.move(p.x+(p.x<=0?56.f:-56.f),p.y);break;
        case Gesture::Rub:g.move(60,0);g.move(-60,0);break;
        case Gesture::Swirl:
            for(int i=1;i<=16;++i){
                const float a=6.28318530718f*i/16;
                g.move(48*std::cos(a),48*std::sin(a));
            }
            break;
        case Gesture::Gather:g.move(0,0);break;
        case Gesture::Pull:g.move(p.x,p.y-40);break;
        case Gesture::Hold:g.update(1.2f);break;
        case Gesture::Guide:g.move(76,0);break;
        }
        g.release();
        require(g.progress()>0,"valid gesture ignored");
    }
}
void vertical(const Art &style){
    const std::string ticket="event-"+std::string(style.type);
    const auto *c=authority::find(style.type);
    const auto *t=cardText(style.type);
    require(c&&t&&t->effect==style.effect&&style.effect==authority::code(c->effect),"effect disagreement");
    require(int(style.gesture)==int(c->family)&&int(t->path)==int(c->family),"gesture mismatch");
    require(style.count<=Feedback::limit&&style.count>=1&&style.cell>=0&&style.cell+style.frames<=64,"atlas");
    require(!t->title(false).empty()&&!t->title(true).empty()&&!t->instruction(false).empty()&&
            !t->instruction(true).empty()&&!t->success(false).empty()&&!t->success(true).empty(),"text");
    const int goal=style.gesture==Gesture::Collect||style.gesture==Gesture::Brush||style.gesture==Gesture::Catch||
        style.gesture==Gesture::Scatter||style.gesture==Gesture::Gather||style.gesture==Gesture::Pull?
        (style.count*7+9)/10:0;
    require(goal==style.goal,"wrong threshold");
    for(bool reduced:{false,true})for(bool hold:{false,true}){
        Interaction g;
        require(g.bind(ticket,style.type,hold),"unregistered");
        for(int i=0;i<80;i++)g.update(.05f,reduced);
        require(g.progress()==0&&!g.touched()&&g.takeCompletion().empty(),"idle completed");
        require(!g.begin(500,500),"camera was captured");
        Ink active;
        Response<Ink>{active,320,220,reduced}.offer(g,1,hold);
        require(active.calls>=style.count,"invisible offer");
        if(hold){
            const auto p=g.piece();
            require(!g.total()&&g.begin(p.x,p.y),"accessible press");
            g.update(.4f,reduced);g.release();g.update(1,reduced);
            near(g.progress(),1.f/3,"hold lost on lift");
            require(g.bind(ticket,style.type,true)&&g.begin(p.x,p.y),"resume hold");
            g.move(p.x+17,p.y);g.update(.5f,reduced);
            near(g.progress(),1.f/3,"out of range");
            g.move(p.x+15,p.y);g.update(.79f,reduced);
            require(g.takeCompletion().empty(),"early hold");
            g.update(.01f,reduced);
        }else{
            trace(g,style);
            require(g.done()==goal&&g.total()==goal,"counter");
        }
        require(g.progress()==1&&g.takeCompletion()==ticket&&!g.held(),"incomplete");
        require(g.pending()&&g.bind(ticket,style.type,hold)&&g.takeCompletion().empty()&&!g.hit(0,0),"duplicate");
        Ink success;
        Response<Ink> r{success,320,220,reduced};
        r.success(g,.18f);
        require(success.calls>=2&&(!reduced||success.calls==2),"missing outcome or reduced particles");
        const int before=success.calls;r.success(g,1.8f);require(before==success.calls,"late particles");
        g.clear();require(!g.held()&&!g.hit(0,0)&&!g.pending(),"stale ticket");
    }
}
void catalogue(){
    std::set<std::string_view> unique;
    for(const auto &row:styles){
        require(unique.insert(row.type).second,"duplicate");
        try{vertical(row);}catch(const std::exception &e){
            std::cerr<<row.type<<": ";throw;
        }
    }
    require(unique.size()==40&&unique.size()==std::size(authority::catalogue),"incomplete catalog");
    Interaction g;
    require(!g.bind("","seeds")&&!g.bind("id","unknown"),"unknown gesture");
}
void reject(){
    Interaction g;
    for(auto id:{"fire","vortex","snake","weeds","raincloud","birds","branch","dustdevil","lightning"}){
        g.bind(id,id);
        const auto p=g.piece();
        require(g.begin(p.x,p.y),"stationary begin");
        for(int k=0;k<60;k++)g.update(.05f);
        require(g.progress()==0&&g.takeCompletion().empty(),"passive success outside hold mode");
        g.release();
    }
    g.bind("flower","flower");require(g.begin(0,0),"flower");
    g.update(.6f);g.release();g.update(2.f);near(g.progress(),.5f,"flower restart");
    require(g.begin(0,0),"flower resume");g.update(.6f);require(g.takeCompletion()=="flower","flower rest");
    g.bind("tap","star");require(g.begin(0,0),"tap");g.cancel();
    require(!g.held()&&g.progress()==0&&g.takeCompletion().empty(),"second finger completed tap");
    g.bind("grab","dew");g.begin(0,0);g.release();
    require(g.done()==1,"group catch");
    g.begin(0,0);g.release();require(g.done()==1,"same dew counted twice");
    g.bind("wipe","seeds");g.begin(0,0);g.move(-72,0);g.move(72,0);
    require(g.done()>1,"lost coalesced sweep");
    g.bind("root","weeds");g.begin(0,0);g.move(0,50);g.move(58,50);g.release();
    require(!g.done(),"sideways pull");
    g.begin(0,0);g.move(0,-35);require(!g.done(),"premature pull");
    g.move(0,-36);require(g.done()>=1,"36 unit pull");
    g.bind("limb","branch");g.begin(0,0);g.move(47,0);
    require(g.takeCompletion().empty(),"short branch");g.move(48,0);require(g.takeCompletion()=="limb","branch");
    g.bind("nest","birds");g.begin(0,0);g.move(23,0);
    require(!g.done(),"early scatter");g.move(24,0);require(g.done()>=1,"scatter");
    g.bind("ring","vortex");g.begin(52,0);g.move(-52,0);g.move(52,0);
    for(int i=0;i<20;i++)g.move(52,float(i%2));
    require(g.progress()==0,"center or jitter counted");
    g.release();
    for(int j=0;j<2;j++){
        g.begin(52,0);
        for(int k=1;k<=8;k++){
            const float a=-k*3.14159265f/8;
            g.move(52*std::cos(a),52*std::sin(a));
        }
        g.release();
        near(g.progress(),(j+1)*.5f,"multi-stroke swirl");
    }
    g.bind("border","fire");g.begin(0,0);g.move(180,0);g.move(220,0);
    near(g.progress(),.4f,"outside travel counted");
    g.bind("rub","fire");g.begin(0,0);g.move(60,0);g.move(-39,0);
    require(g.progress()<1,"short rub");g.move(-40,0);
    require(g.takeCompletion()=="rub","rub distance");
    g.bind("snake","snake");require(!g.begin(-52,0)&&g.begin(0,0),"snake head");
    g.move(40,0);g.release();near(g.piece().x,40,"snake rewind");
    require(g.begin(40,0),"snake resume");g.move(73,0);require(g.takeCompletion()=="snake","snake goal");
    g.bind("drop","raincloud");g.begin(64,0);g.move(37,0);
    require(!g.done(),"premature rain");g.move(36,0);g.release();require(g.done()>=1,"rain destination");
    g.bind("replacement","spirit");require(!g.held()&&g.progress()==0&&!g.pending(),"state leakage");
}
void feedback(){
    Feedback f;
    std::array<Piece,Feedback::limit> p{};
    p[0].x=16;p[0].progress=.2f;
    f.elapsed=.2f;f.record(0,p[0]);f.elapsed=.3f;
    int n=0;
    f.draw(cueFor("weeds"),p,1,0,false,[&](Cue c,float x,float,float size,float alpha){
        require(c.cell==45&&size>0&&alpha>0&&alpha<=.7f,"dust shape");
        if(!n)near(x,19.2f,"mark speed");
        ++n;
    });
    require(n==3,"triplet");
    f.draw(cueFor("weeds"),p,1,0,true,[](auto...){require(false,"reduced particle");});
    f.elapsed=1;
    f.draw(cueFor("weeds"),p,1,0,false,[](auto...){require(false,"expired particle");});
}
}
int main(){
    try{
        catalogue();reject();feedback();
        std::cout<<"40 events x gesture/hold x normal/reduced, ES/EN and interruption controls passed\n";
        return 0;
    } catch (const std::exception &e){std::cerr<<e.what()<<'\n';return 1;}
}
