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
    s.camera.yaw+=.15f;
    s.step(.05f);
    check(!s.f.selectable() && s.draw().sprites>0,"camera motion should track the active icon");
    s.f.read({{"fieldGestures",true}});s.step(.1f,false,false,true);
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
void offscreenResume(){
    Fixture s;
    s.open("after-pan","seeds",true);
    check(s.f.confirm(true),"hold before pan");
    s.step(.4f);s.f.observation();
    const float progress=s.f.testProgress();
    s.camera.x=80;s.step(.1f);
    const auto away=s.f.observation();
    check(away && away->at("visible").empty()&&!s.f.selectable(),"distant offer stole camera input");
    Json omitted={{"fieldGestures",true}};
    s.f.read(omitted);s.step(.1f);s.f.observation();
    s.camera.x=0;s.step(.1f);
    const auto back=s.f.observation();
    check(back && back->at("visible")==Json::array({"plant-1"}),"target not reported on return");
    s.f.read(s.d);s.step(.1f);s.f.observation();
    check(s.f.testProgress()==progress&&progress>0&&s.f.confirm(true),"progress lost outside view");
    for(int i=0;i<9;i++)s.step(.1f);
    s.camera.x=80;s.step(.1f);
    const auto completed=s.f.observation();
    check(completed&&completed->at("completed")=="after-pan"&&completed->at("visible").size()==1,
          "camera replaced pending completion");
    s.step(.1f);
    const auto next=s.f.observation();
    check(next&&next->at("visible").empty()&&!next->contains("completed"),"stale completion replay");
}
void nearFooter(){
    // Mapungubwe, crop near the lower edge at the initial orbit.
    constexpr int width=907,height=408;
    Fixture s;
    s.camera.x=83; s.camera.z=0; s.camera.y=0;
    s.camera.yaw=.5f; s.camera.pitch=.72f; s.camera.distance=25;
    s.plants.front().x=82.5f; s.plants.front().z=6;
    auto frame=[&](bool roof=false){
        s.f.frame(s.plants,s.walls,s.camera,width,height,1,false,.04f,false,false,
                  [roof](float,float,float){return roof;});
    };
    float vp[16],u=0,v=0;
    wild::WorldScene scene{};
    check(wild::worldView(83,0,0,.5f,.72f,25,width,height,scene,vp)&&
          wild::worldNdc(vp,82.5f,.85f,6,u,v),"initial crop projection");
    float x=(.5f+.5f*u)*width,y=(.5f-.5f*v)*height;
    auto safe=Card::safe(width,height);
    const float limit=safe.y+safe.h-78;
    check(y>limit&&y<limit+24,"fixture no longer near footer");
    check(!Card::fits(x,y,width,height),"original projection was inside");
    float u1=x,v1=y;
    check(Card::locate(u1,v1,width,height)&&u1==x&&v1==limit,"footer projection");
    auto b=Card::layout(u1,v1,width,height);
    check(b.w>0 && b.y>=safe.y && b.y+b.h<=v1-78 && b.x>=safe.x &&
          b.x+b.w<=safe.x+safe.w,"card crossed gesture or HUD");
    std::cout<<"orbit "<<x<<" "<<y<<" -> "<<u1<<" "<<v1<<" card "<<b.x<<" "<<b.y
             <<" "<<b.w<<" "<<b.h<<" safe bottom "<<safe.y+safe.h<<'\n';
    for(auto invalid:std::array<Card::Box,5>{{
        {x,limit+24.1f},{x,365.f},{855.f,y},{x,35.f},{x,-1.f}}}){
        check(!Card::locate(invalid.x,invalid.y,width,height),"HUD target acquired");
    }
    for(int delta:{-20,0,20}){
        float yy=safe.cy()+delta;
        check(Card::locate(x,yy,width,height)&&yy==safe.cy()+delta,"valid centre moved");
    }
    for(const std::string kind:{"seeds","debris"})for(bool hold:{false,true})for(bool reduced:{false,true}){
        Fixture q;q.camera=s.camera;q.plants=s.plants;
        q.f.settings("adaptive",hold,false);
        q.d["microevent"]={{"id","swipe"},{"targetId","plant-1"},{"type",kind},{"status","active"},
                           {"remainingMicros",10000000},{"durationMicros",10000000},{"effect","M"},{"amount",1}};
        q.f.read(q.d);
        int contacts=0,finished=0;
        auto sample=[&]{
            q.f.frame(q.plants,q.walls,q.camera,width,height,1,false,.04f,reduced);
            auto view=q.f.observation();
            if(view){
                contacts+=view->value("contact","")=="swipe";
                finished+=view->value("completed","")=="swipe";
            }
        };
        sample();
        check(q.f.begin(x,limit),"missed first piece");
        // Sweep across the shifted target without entering the footer.
        if(!hold)for(int j=0;j<7;j++){
            float y2=limit+(j-3)*16;
            for(int i=0;i<15;i++)q.f.move(x+(j%2?70-i*10:i*10-70),y2);
        }
        for(int i=0;i<36;i++)sample();
        q.f.release();sample();
        check(contacts==1&&finished==1,"full gesture");
    }
    for(auto wh:std::array<std::array<int,2>,5>{{{907,408},{390,844},{1280,720},{844,390},{520,240}}}){
        auto a=Card::safe(wh[0],wh[1]);
        for(int i=0;i<=wh[1];i++){
            float yy=i;bool ok=Card::locate(a.cx(),yy,wh[0],wh[1]);
            if(ok)check(std::abs(yy-i)<=24&&yy>=a.y+78&&yy<=a.y+a.h-78,"bounds");
            if(Card::fits(a.cx(),i,wh[0],wh[1])) check(ok&&yy==i,"valid point moved");
        }
    }
    for (const auto &style:styles) {
        Fixture q;
        q.camera=s.camera;q.plants=s.plants;
        q.f.settings("adaptive",false,false);
        q.d["microevent"]={{"id","tap"},{"targetId","plant-1"},{"type",std::string(style.type)},
                          {"status","active"},{"remainingMicros",10000000},{"durationMicros",10000000},
                          {"effect",std::string(style.effect)},{"amount",1}};
        q.f.read(q.d);
        q.f.frame(q.plants,q.walls,q.camera,width,height,1,false,.04f);
        check(q.f.selectable()&&q.draw().sprites>0,"normal gesture hidden");
        check(!q.f.hit(841,370)&&!q.f.begin(841,370)&&!q.f.hit(854,257)&&
              !q.f.begin(854,257)&&!q.f.hit(742,372),"gesture on button");
        if(style.type=="seeds"||style.type=="debris"){
            check(q.f.begin(x,limit),"missed shifted gesture");
            q.f.move(x+42,limit);q.f.release();
        }
    }
    s.f.settings("adaptive",true,false);
    s.f.read(s.d);frame();
    auto initial=s.f.observation();
    check(initial&&initial->at("visible")==Json::array({"plant-1"}),"initial crop lost");
    s.d["microevent"]={{"id","near"},{"targetId","plant-1"},{"type","seeds"},{"status","active"},
       {"remainingMicros",10000000},{"durationMicros",10000000},{"effect","M"},{"amount",1},{"intro",true}};
    s.f.read(s.d);
    frame();frame();
    check(s.f.selectable()&&s.draw().sprites>0,"near crop not drawn");
    check(s.f.begin(x,limit),"adjusted touch");
    s.f.release();
    frame(true);
    check(!s.f.selectable()&&!s.f.hit(x,limit),"occluded target moved into view");
    frame();s.camera.yaw+=.15f;frame();
    check(!s.f.selectable(),"orbit retained touch");
    s.plants.front().z=60;frame();
    check(!s.f.selectable(),"offscreen crop moved into view");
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
    pauseAndBlock();offscreenResume();responses();nearFooter();
    std::cout<<"field: 40 hold receipts and expiries, pause, camera, occlusion, prompts, rejection paths passed\n";
    return 0;
}catch(const std::exception &e){std::cerr<<e.what()<<'\n';return 1;}
