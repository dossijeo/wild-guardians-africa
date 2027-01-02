#include "hud-feedback.h"
#include "campaign/hud-events.h"
#include <iostream>
#include <stdexcept>
using J=nlohmann::json;

namespace {
struct Camera { float x=0,y=0,z=0,yaw=0,pitch=.68f,distance=22; };
struct Painter {
    std::vector<UiVertex> vertices;
    UiVertex whiteVertex() const { return {}; }
    std::string layer,labels;
    float size=0,x=0;
    void sprite(const std::string &id,float left,float,float w,float,uint32_t=0xffffffff) {
        if (id=="hud-confirm") { size=w; x=left+w/2; }
        else if (id!="notice") layer=id;
    }
    void text(const std::string &s,float,float,float,float,uint32_t) { labels+="["+s+"]"; }
    bool has(const std::string &s) const { return labels.find("["+s+"]")!=std::string::npos; }
};
Painter frame(wild::HudFeedback &f,double time,bool reduced=false,bool blocked=false,bool notices=false) {
    Painter p;
    f.update(blocked,false,reduced,notices,time);
    f.draw(p,Camera{},1280,720,false);
    return p;
}
void check(bool good,const char *label) {
    if (!good) throw std::runtime_error(label);
}
}

static void chain(int hz,int speed) {
    struct Overlay {
        int alpha=0,layers=0;
        std::string last;
        void sprite(const char *id,int,int,int,int,uint32_t color) {
            alpha+=int(color&255);
            ++layers;
            last=id;
        }
    };
    wild::HudFeedback f;
    wild::render::SpellOverlay spells;
    const int casts[]={0,7,15,17,19,20,62,100};
    const char *kinds[]={"growth","growth","multiply","shield","multiply","multiply","growth","shield"};
    int intervals=0,previous=0,jump=0;
    for (int i=0;i<=15*hz;++i) {
        const double t=double(i)/hz;
        // The power selection page suspends simulation but still draws the chain.
        const bool page=t>=3 && t<4;
        for (int c=0;c<8;++c)
            if (i*10==hz*casts[c]) f.accept({{"spell",kinds[c]}},spells,1000*t);
        spells.observe("growth",speed*(t-std::clamp(t-3.,0.,1.)),t);
        f.update(page,false,false,false,1000*t);
        Overlay p;
        f.drawSpells(p,spells,1280,720,false);
        if (p.alpha && !previous) ++intervals;
        jump=std::max(jump,std::abs(p.alpha-previous));
        previous=p.alpha;
        if (page) check(p.alpha==255 && p.last=="juice-multiply","chain lost in spell picker");
        check(p.layers<=3 && p.alpha<=256,"stacked spell borders");
        check(spells.animating()==(t<15),"selector refresh lifetime");
    }
    check(intervals==1 && !previous && jump<=360/hz+1,"spell chain discontinuity");
    std::cout << hz << " Hz x" << speed << " intervals=" << intervals << " maxDelta=" << jump << '\n';
    // No intervening presentation or simulation tick. The last confirmed kind wins.
    f.accept({{"spell","growth"}},spells,16000);
    f.accept({{"spell","shield"},{"nightfall",true}},spells,16000);
    for (double t:{16000.,17200.}) {
        f.update(false,false,false,false,t);
        Painter p;
        f.drawSpells(p,spells,1280,720,false);
        f.draw(p,Camera{},1280,720,false);
        if (t>16000) check(p.layer=="juice-shield","same tick, nightfall priority");
    }
    f.accept({{"raid",true}},spells,17300);
    f.update(false,false,false,false,17300);
    Overlay p;
    f.drawSpells(p,spells,1280,720,false);
    check(!spells.animating() && !p.layers,"urgent layer priority");
}

int main() {
    for(const char *event:{"nightfall","raid","critical","victory","defeat","dawn"}) {
        wild::HudFeedback fx;
        fx.accept({{event,1}},100);
        frame(fx,100);
        const auto p=frame(fx,800);
        check(!p.layer.empty() && p.vertices.size()>500 && p.vertices.size()%3==0,event);
        for(const auto &v:p.vertices)
            check(std::isfinite(v.x)&&std::isfinite(v.y)&&v.a>=0&&v.a<=1,event);
        const auto quiet=frame(fx,900,true);
        check(!quiet.layer.empty() && quiet.vertices.empty(),"reduced motion");
        check(frame(fx,4600).layer.empty(),"expired overlay");
    }
    for (int hz:{30,60,120}) for (int speed:{1,5}) chain(hz,speed);
    wild::campaign::presentation::HudEvents source;
    J game={{"day",1},{"plants",J::array({{{"id","p"},{"x",0},{"z",0}}})}};
    auto publish=[&](J events) {
        J reply;
        source.publish(reply,game,events,[](float,float){return -.12f;});
        return reply.contains("hudFeedback")?reply.at("hudFeedback"):J::object();
    };
    for (auto k:{"growth","shield","multiply","attack"}) {
        const auto f=publish(J::array({{{"type","SpellActivated"},{"kind",k}}}));
        check(f.value("spell","")==(std::string(k)=="attack"?"":k),"confirmed spell selection");
    }
    game["_commandPayments"]={10,-6,4,-3};
    auto facts=publish(J::array({{{"type","CropPlaced"},{"targetId","p"}}}));
    check(!game.contains("_commandPayments") && publish(nullptr).empty(),"command history replayed");
    check(facts.at("ring").at(3)==true,"crop confirmation");
    wild::HudFeedback f;
    f.accept(facts,0);
    const auto a=frame(f,119),b=frame(f,120);
    check(a.labels.empty() && b.has("+14") && b.has("-9"),"120 ms independent debit and credit");
    check(a.size>0 && b.size>a.size && b.x==640 && !frame(f,380).size,"ring projection");
    f.accept({{"payments",{"2","-1"}}},400);
    check(frame(f,540).has("+16") && frame(f,540).has("-10"),"merge");
    check(!frame(f,920).has("-10") && f.animating(),"debit expiry");
    check(frame(f,1070).labels.empty() && !f.animating(),"credit expiry");
    f.accept({{"payments",{"9007199254740993","7"}}},1100);
    check(frame(f,1320).has("+9.007.199.254.741.000"),"lossy doubles");
    f.accept(facts,1500);
    check(frame(f,1510,true).size==frame(f,1750,true).size,"reduced motion");
    for (auto type:{"PlacementCommitted","WallChainBuilt","VillageFounded"}) {
        auto pin=publish(J::array({{{"type",type},{"presentation",{{"x",900},{"z",1}}}}}));
        check(pin.at("ring").at(3)==false,"build confirmation");
        f.accept(pin,2000);
        check(!frame(f,2140).size,"offscreen ring");
    }
    const J hit=J::array({{{"type","StructureHit"},{"targetId","c"},
        {"structureHit",{{"maxHp",600},{"hp",201},{"criticalThreshold",201}}}}});
    const auto critical=publish(hit);
    check(critical.contains("critical") && publish(hit).empty(),"warning repeated");
    game["day"]=2;
    check(publish(hit)==critical,"daily reset");
    wild::HudFeedback notice;
    notice.accept({{"nightfall",true}},0);
    check(frame(notice,100).layer=="hud-nightfall","nightfall");
    notice.accept({{"raid",true}},200);
    check(frame(notice,300).layer=="hud-raid-edge","raid");
    notice.accept(critical,400);
    notice.accept({{"raid",true}},430);
    check(frame(notice,530).layer=="hud-critical","critical priority");
    notice.accept({{"defeat",true}},700);
    check(frame(notice,810,false,true).layer=="hud-defeat","result behind panel");
    check(frame(notice,3810).layer.empty(),"result expiration");
    notice.accept({{"dawn",10}},4000);
    check(frame(notice,4300,false,true).labels.empty() && frame(notice,4700,false,false,true).labels.empty(),"defer");
    check(frame(notice,6200).has("* Noche 10 superada") && frame(notice,7200).layer=="hud-dawn","milestone");
    notice.accept({{"dawn",11}},9000);
    check(frame(notice,21100).labels.empty(),"late dawn");
    auto collapse=publish(J::array({{{"type","StructureRuined"},{"structureKind","center"}}}));
    for (int mode=0;mode<4;++mode) {
        wild::HudFeedback shake;
        shake.accept(collapse,0);
        const auto d=shake.update(mode==1,mode==2,mode==3,false,30);
        check(mode?d==0:std::abs(d-.05*std::sin(11.)*100/130)<1e-6,"shake");
        shake.accept(collapse,100);
        check(shake.update(false,false,false,false,130)==0,"retrigger");
    }
    std::cout<<"HUD feedback OK\n";
}
