#include "micro-interaction.h"
#include "campaign/micro-catalog.h"
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <set>
#include <utility>

namespace {
using namespace wild::hud::micro;
void require(bool ok,const char *label) {
    if (!ok) throw std::runtime_error(label);
}

std::pair<float,float> target(Interaction &gesture) {
    bool found=false;
    float px=0,py=0;
    gesture.draw([&](int cell,float x,float y,float size,float alpha){
        require(cell>=0 && cell<64 && size>0 && alpha>0 && alpha<=1,"bad particle");
        if (gesture.hit(x,y)) {px=x; py=y; found=true;}
    });
    require(found,"no visible particle");
    return {px,py};
}
void catalogue() {
    Interaction gesture;
    require(!gesture.bind("","seeds") && !gesture.bind("one","unregistered"),"unknown gesture");
    std::set<std::string_view> unique;
    for (auto &row:styles) {
        require(unique.insert(row.type).second,"duplicate art");
        require(wild::campaign::micro::find(row.type)!=nullptr,"no campaign entry");
        const auto id="ticket-"+std::string(row.type);
        require(gesture.bind(id,row.type),"missing gesture");
        for (int i=0;i<80;++i) gesture.update(.08f);
        require(gesture.progress()==0 && gesture.takeCompletion().empty(),"no automatic success");
        require(!gesture.begin(500,500),"camera was captured");
        auto [x,y]=target(gesture);
        require(gesture.begin(x,y) && !gesture.begin(x,y),"pointer ownership");
        for (int i=0;i<36;++i) {
            require(gesture.bind(id,row.type),"ticket changed");
            gesture.update(.05f);
        }
        require(gesture.takeCompletion()==id && !gesture.held(),"hold did not finish");
        require(gesture.bind(id,row.type) && gesture.takeCompletion().empty() && !gesture.hit(x,y),
                "duplicate gesture on repeated view");
        gesture.clear();
        require(!gesture.held() && !gesture.hit(x,y),"stale input");
    }
    require(unique.size()==std::size(wild::campaign::micro::catalogue),"missing art");
}
void feedback() {
    int families[6]{};
    for (const auto &row:styles) {
        const auto cue=cueFor(row.type);
        const int group=cue.glow ? 1 : cue.cell==7 ? 0 : cue.cell==32 ? 2 :
                        cue.cell==45 ? 3 : cue.cell==24 ? 4 : cue.cell==18 ? 5 : -1;
        require(group>=0,"missing feedback family");
        ++families[group];
    }
    const int expected[]={8,5,1,15,10,1};
    require(std::equal(std::begin(families),std::end(families),std::begin(expected)) &&
            cueFor("flower").cell==7 && cueFor("butterflies").cell==7,"feedback overrides");
    std::array<Piece,1> pieces{};
    Feedback feedback;
    feedback.elapsed=.3f;
    pieces[0].progress=.17f;
    feedback.record(0,pieces[0]);
    require(feedback.marks[0].at<0,"early feedback");
    pieces[0].progress=.18f;
    pieces[0].x=16;
    feedback.record(0,pieces[0]);
    pieces[0].x=80;
    pieces[0].progress=.19f;
    feedback.elapsed=.4f;
    feedback.record(0,pieces[0]);
    for (bool reduced : {false,true}) {
        int n=0;
        feedback.draw(cueFor("weeds"),pieces,1,0,reduced,[&](Cue c,float x,float,float size,float alpha){
            require(c.cell==45 && size>0 && alpha>0 && alpha<=.7f,"dust shape");
            if (!n) require(std::abs(x-16-(reduced?.8f:3.2f))<.001f,"moving mark or wrong speed");
            ++n;
        });
        require(n==3,"expected a triplet");
    }
    feedback.elapsed=.8f;
    feedback.draw(cueFor("birds"),pieces,1,0,false,[](auto...){require(false,"expired mark");});
    Interaction hint;
    hint.bind("novice","flower");
    for (int i=0;i<25;++i) hint.update(.1f);
    require(hint.hint(0,false)>1 && hint.hint(hint.modeBit(),false)==1 && hint.hint(0,true)==1,
            "unlearned gesture hint");
    require(hint.begin(0,0) && hint.hint(0,false)==1,"claimed gesture still hinted");
    Interaction star;
    star.bind("tap","star");
    star.update(.08f,true);
    require(star.begin(0,0),"star claim");
    star.update(.05f,true);
    require(star.takeCompletion()=="tap","star completion changed");
    Afterglow tail;
    star.snapshot(tail);
    star.clear();
    int marks=0;
    tail.draw(true,[&](Cue cue,float,float,float,float){require(cue.glow,"magic"); ++marks;});
    require(marks==4,"progress and final scatter lost on ticket removal");
    tail.step(.56f,true);
    tail.draw(false,[](auto...){require(false,"late scatter");});
}
void movement() {
    Interaction gesture;
    gesture.bind("a","flower");
    auto [x,y]=target(gesture);
    gesture.begin(x,y);
    gesture.update(.08f);
    gesture.release();
    for(int i=0;i<20;++i) gesture.update(.08f);
    require(!gesture.held() && gesture.progress()==0,"early release");
    gesture.bind("b","star");
    auto [u,v]=target(gesture);
    require(gesture.begin(u,v) && gesture.takeCompletion()=="b","tap a star");
    gesture.bind("c","snake");
    require(gesture.begin(0,0),"snake");
    gesture.move(80,0);
    require(gesture.takeCompletion().empty(),"stopped near the crop");
    gesture.move(130,0);
    require(gesture.takeCompletion()=="c","guided away");
    for(auto type:{"storm","termites","locusts","dustdevil","weeds","raincloud"}) {
        gesture.bind(type,type);
        auto [a,b]=target(gesture);
        gesture.begin(a,b);
        gesture.move(4,4);
        for(int i=0;i<6;++i) gesture.update(.05f);
        gesture.move(-60,30);
        gesture.move(25,60);
        gesture.move(60,-35);
        require(gesture.progress()>0,"gesture without progress");
    }
    gesture.bind("new","flower");
    require(!gesture.held() && gesture.progress()==0 && gesture.takeCompletion().empty(),"crossed ticket");
}
}
int main() {
    try {
        catalogue();
        feedback();
        movement();
        std::cout<<std::size(wild::hud::micro::styles)<<" interactive events, holds, taps and sweeps passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr<<e.what()<<'\n';
        return 1;
    }
}
