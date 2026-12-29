#include "micro-card.h"
#include <iostream>
#include <set>
#include <stdexcept>
#include <vector>
namespace {
using namespace wild::hud::micro;
void require(bool ok,const char *label){if(!ok)throw std::runtime_error(label);}
struct Ui {
    std::vector<std::string> labels;
    int sprites=0;
    void sprite(const std::string &name,float x,float y,float w,float h,uint32_t){
        require(!name.empty()&&std::isfinite(x+y+w+h)&&w>0&&h>0,"invalid sprite");
        ++sprites;
    }
    void text(const std::string &s,float x,float y,float size,float maxWidth,uint32_t){
        require(std::isfinite(x+y)&&!s.empty()&&size>0&&maxWidth>0,"invalid label");
        labels.push_back(s);
    }
    bool has(const std::string &s)const{return std::find(labels.begin(),labels.end(),s)!=labels.end();}
};
CardView view(){
    CardView v;
    v.width=1280;v.height=720;v.x=640;v.y=360;
    v.remaining=v.duration=10;v.amount=1;v.type="seeds";v.effect="M";v.total=10;
    return v;
}
void catalog(){
    std::set<std::string_view> ids;
    int counts[4]{};
    for(const auto &row:cardTexts){
        require(ids.insert(row.type).second&&cardText(row.type)==&row,"key");
        ++counts[row.effect=="M"?0:row.effect=="D"?1:row.effect=="G"?2:3];
        for(bool en:{false,true})for(bool hold:{false,true})for(bool reduced:{false,true}){
            Card c;auto v=view();
            v.english=en;v.type=row.type;v.hold=hold;v.reduced=reduced;v.effect=row.effect;v.amount=row.effect=="G"?5:1;
            c.frame(1.4f,true,reduced,false,false,0);
            Ui ui;c.draw(ui,v);
            require(ui.has(row.title(en))&&ui.has(benefit(v.effect,false)(en)),"offer");
            require(ui.has(hold?holdInstruction(en):row.instruction(en))&&ui.has("0/10")!=hold,"accessibility");
            require(!ui.has(row.success(en))&&ui.sprites<230,"early success or excessive sprites");
            c.phase(v.phase=CardPhase::Pending);
            c.frame(.19f,true,reduced,false,false,1);
            require(!c.waitingDot(),"pending threshold");
            c.frame(.02f,true,reduced,false,false,1);
            Ui pending;c.draw(pending,v);
            require(c.waitingDot()&&pending.has(confirming(en))&&!pending.has(row.success(en)),"pending");
            c.phase(v.phase=CardPhase::Success);v.value=100;
            c.frame(.9f,true,reduced,false,false,1);
            Ui won;c.draw(won,v);
            require(won.has(row.success(en))&&won.has(benefit(v.effect,true)(en)),"missing result");
            require(won.has("100/100")== (v.effect=="D"),"meter");
            c.phase(v.phase);
            c.frame(.91f,true,reduced,false,false,1);
            require(c.finished(),"result rearmed");
        }
    }
    require(!cardText("unknown")&&ids.size()==40&&counts[0]==14&&counts[1]==7&&counts[2]==15&&counts[3]==4,"catalog");
}
void timings(){
    Card c;auto v=view();
    c.frame(.2f,true,false,false,false,0);
    for(bool en:{false,true}){
        v.english=en;
        Ui ui;c.draw(ui,v);
        require(ui.has(cardText(v.type)->title(en))&&ui.has(benefit(v.effect,false)(en)),"contextual offer");
        require(!ui.has(en?"Guardian":"Guardián")&&!ui.has(en?"Follow the gesture if you like.":"Sigue el gesto si te apetece."),"extra greeting");
    }
    v.english=false;
    const auto sample=[&](float dt,bool contact=false){
        c.frame(dt,true,false,contact,false,0);Ui ui;c.draw(ui,v);return ui.sprites;
    };
    const int normal=sample(.9f);
    require(sample(.2f)>normal&&sample(1.1f)==normal&&sample(1.2f)>normal,"hand timing");
    require(sample(.01f,true)==normal,"hand after touch");
    c.frame(.69f,true,false,true,true,0);require(!c.correcting(),"early correction");
    c.frame(.02f,true,false,false,true,0);require(c.correcting(),"no correction");
    c.frame(.01f,true,false,false,true,.2f);require(!c.correcting(),"progress ignored");
    for(auto p:{CardPhase::Expired,CardPhase::Silent,CardPhase::Full,CardPhase::Farmer,CardPhase::Missing,
        CardPhase::Water,CardPhase::Limit,CardPhase::Mature,CardPhase::Short}){
        c.phase(v.phase=p);v.amount=0;
        c.frame(3.f,false,false,false,false,0);require(!c.finished(),"pause");
        c.frame(.1f,true,false,false,false,0);
        Ui ui;c.draw(ui,v);
        if(p!=CardPhase::Silent)require(ui.has(exitText(p)(false))&&ui.has(noPenalty(false))&&!ui.has("+1 moneda"),"reason");
        c.frame(p==CardPhase::Silent?.26f:1.31f,true,false,false,false,0);
        require(c.finished(),"exit");
    }
    c.phase(CardPhase::Interrupted);require(c.finished(),"priority");
}
void placement(int w,int h){
    const auto safe=Card::safe(float(w),float(h));
    require(Card::fits(w*.5f,h*.5f,float(w),float(h)),"center offer");
    require(!Card::fits(10,10,float(w),float(h)),"edge");
    for(int x=0;x<w;x+=9)for(int y=0;y<h;y+=9){
        const auto b=Card::layout(float(x),float(y),float(w),float(h));
        if(!b.w)continue;
        require(b.x>=safe.x-.001f&&b.y>=safe.y-.001f&&b.x+b.w<=safe.x+safe.w+.001f&&
            b.y+b.h<=safe.y+safe.h+.001f&&b.apart({x-72.f,y-72.f,144,144}),"gesture overlap");
    }
    Card c;c.phase(CardPhase::Expired);c.suggest(true,float(w),float(h));
    require(!c.promptVisible(),"early prompt");
    c.frame(1.5f,true,false,false,false,0);
    const auto yes=c.button(1),no=c.button(2);
    require(yes.w>=48&&yes.h>=48&&no.w>=48&&no.h>=48&&yes.apart(no),"button size");
    require(c.promptBegin(yes.cx(),yes.cy())&&c.promptHeld(),"capture");
    c.promptMove(no.cx(),no.cy());c.promptRelease();
    require(!c.takeHoldChoice()&&c.promptVisible(),"cross tap");
    c.promptBegin(yes.cx(),yes.cy());c.promptCancel();c.promptRelease();
    require(!c.takeHoldChoice(),"cancel");
    c.promptBegin(no.cx(),no.cy());c.promptRelease();require(!c.takeHoldChoice()&&!c.promptVisible(),"decline");
    c.suggest(false,float(w),float(h));c.promptBegin(yes.cx(),yes.cy());c.promptRelease();
    require(c.takeHoldChoice()&&!c.takeHoldChoice()&&!c.promptHit(yes.cx(),yes.cy()),"one acceptance");
}
}
int main(){
    catalog();timings();
    placement(1280,720);placement(390,844);placement(844,390);placement(725,408);placement(616,300);
    require(!Card::fits(220,140,440,280),"defer obstructed prompt");
    std::cout<<"field cards OK\n";
}
