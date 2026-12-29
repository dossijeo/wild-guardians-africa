#define WILD_HUD_TEST
#include "micro-field.h"
#include <iostream>
#include <stdexcept>
#include <set>

namespace {
using namespace wild::hud::micro;
using Json=nlohmann::json;
static void check(bool b,const char *label){if(!b)throw std::runtime_error(label);}
struct Target {std::string id="plant-1";float x=0,y=0,z=0;bool eligible=true;};
struct Ink {
    int sprites=0;
    std::set<std::string> strings;
    void sprite(const std::string&,float x,float y,float w,float h,uint32_t){
        check(std::isfinite(x+y+w+h)&&w>=0&&h>=0,"sprite");++sprites;
    }
    void text(const std::string &text,float x,float y,float size,float width,uint32_t){
        check(std::isfinite(x+y+size+width)&&width>0,"text geometry");strings.insert(text);
    }
};
struct Fixture {
    Field f;
    WorldCamera camera{};
    std::vector<Target> plants{Target{}},walls;
    int rate=1;
    Json d={{"fieldGestures",true}};
    void step(float dt,bool paused=false,bool blocked=false,bool roof=false){
        camera.y=.85f;
        f.frame(plants,walls,camera,1280,720,rate,blocked,dt,false,paused,[roof](float,float,float){return roof;});
    }
    void open(std::string id,std::string type,bool accessible=false){
        const auto text=cardText(type);
        check(text!=nullptr,"no text");
        d.erase("microReceipt");
        d["microevent"]={{"id",id},{"targetId","plant-1"},{"type",type},{"status","active"},
            {"remainingMicros",10000000},{"durationMicros",10000000},{"effect",std::string(text->effect)},
            {"amount",text->effect=="G"?5:1},{"intro",type=="seeds"}};
        f.settings("adaptive",accessible,false);
        f.read(d);step(.2f);f.observation();
        check(f.selectable()&&f.testLocated(),"missing offer");
    }
    void receipt(std::string result,std::string why,bool tried=true,bool suggest=false){
        auto m=d.at("microevent");
        d.erase("microevent");
        d["microReceipt"]={{"ticket",m.at("id")},{"targetId","plant-1"},{"type",m.at("type")},
            {"effect",m.at("effect")},{"amount",result=="success"?m.at("amount"):Json(0)},
            {"result",result},{"reason",why},{"attempted",tried},{"value",100},{"suggestHold",suggest}};
        f.read(d);
    }
    Ink draw()const{Ink ink;f.draw(ink);return ink;}
};
void pauseAndBlock(){
    Fixture s;
    s.open("1","seeds",true);
    check(s.f.confirm(true)&&s.f.confirm(true),"key-down");
    s.step(.4f);
    auto observed=s.f.observation();
    check(observed&&observed->at("contact")=="1"&&!observed->contains("completed"),"missing first touch");
    s.step(1,true);
    auto view=s.f.observation();
    check(view&&view->at("paused")==true&&!s.f.held()&&!s.f.hit(640,360),"pause did not release");
    s.f.read({{"fieldGestures",true}});
    s.step(2,true);
    s.f.read(s.d);s.step(.1f);
    check(std::abs(s.f.testProgress()-1.f/3)<1.e-5f&&s.f.confirm(true),"partial progress lost");
    s.rate=5;s.step(.79f);
    check(s.f.testPhase()==CardPhase::Offer,"accelerated");
    s.step(.01f);
    auto paid=s.f.observation();
    check(paid&&paid->at("completed")=="1"&&!paid->contains("contact"),"no hold completion");
    s.f.read(s.d);s.step(.24f);
    check(s.f.testPhase()==CardPhase::Pending&&!s.f.held()&&!s.f.observation(),"duplicate completion");
    check(!s.draw().strings.count(cardText("seeds")->success(false)),"speculative reward");
    s.receipt("success","ok");
    s.step(.1f);
    check(s.draw().strings.count(cardText("seeds")->success(false))==1,"missing result");
    for(int i=0;i<20;++i){s.f.read(s.d);s.step(.1f);}
    check(s.draw().sprites==0&&!s.f.held(),"receipt replay");
    s.open("2","star");
    check(s.f.begin(640,360),"tap");s.f.cancelPointer();s.step(.04f);
    check(!s.f.observation()&&!s.f.held()&&s.f.testProgress()==0,"pinch completed star");
    s.step(.04f,false,false,true);
    auto hidden=s.f.observation();
    check(hidden&&hidden->at("visible").empty()&&!s.f.hit(640,360),"roof");
    s.step(.04f);s.f.observation();s.camera.yaw+=.15f;s.step(.04f);
    auto moving=s.f.observation();
    check(moving&&moving->at("moving")==true&&!s.f.selectable(),"camera motion");
    s.step(.04f);s.f.observation();s.f.settings("off",false,false);s.step(.04f);
    const auto off=s.f.observation();check(off&&off->at("frequency")=="off"&&!s.f.held()&&!s.f.selectable(),"off");
}
void responses(){
    Fixture s;
    for(const auto &row:styles){
        const auto name=std::string(row.type);
        s.open(name,name);
        s.receipt("expired","expired",false);
        s.step(.1f);check(!s.f.selectable()&&s.f.testPhase()==CardPhase::Silent,"silent expiry");
        s.step(.26f);check(s.draw().sprites==0,"fade");
        s.open("h-"+name,name,true);check(s.f.confirm(true),"hold accessibility");
        for(int i=0;i<12;i++)s.step(.1f);
        const auto v=s.f.observation();
        check(v&&v->at("completed")=="h-"+name,"no completion");
        s.receipt("success","ok");
        s.step(.2f);check(s.draw().strings.count(cardText(name)->success(false))==1,"result mismatch");
    }
    for(auto entry:std::vector<std::pair<std::string,CardPhase>>{
        {"mature",CardPhase::Mature},{"full",CardPhase::Full},{"served",CardPhase::Farmer},
        {"target",CardPhase::Missing},{"water",CardPhase::Water},{"short",CardPhase::Short},
        {"limit",CardPhase::Limit},{"expired",CardPhase::Expired}}){
        s.open(entry.first,"raincloud");
        s.receipt(entry.first=="expired"?"expired":"cancelled",entry.first);
        s.plants.clear();s.step(.1f);
        check(!s.f.selectable()&&s.f.testPhase()==entry.second&&!s.draw().strings.empty(),"cancelled notice");
        s.step(1.31f);check(s.draw().sprites==0,"late cancellation");
        s.plants.emplace_back();
    }
    s.open("suggest","fire");s.receipt("expired","expired",true,true);s.step(1.45f);
    check(s.f.testPrompt(),"missing suggestion");
    Card c;c.resize(1280,720);const auto btn=c.button(1);
    check(s.f.begin(btn.cx(),btn.cy()),"choice");s.f.release();
    s.step(.7f);check(s.f.takeHoldChoice()&&!s.f.takeHoldChoice(),"choice replay or lost");
}
}
int main()try{
    pauseAndBlock();responses();
    std::cout<<"field: 40 hold receipts and expiries, pause, camera, occlusion, prompts, rejection paths passed\n";
    return 0;
}catch(const std::exception &e){std::cerr<<e.what()<<'\n';return 1;}
