#include "micro-interaction.h"
#include "campaign/micro-catalog.h"
#include <iostream>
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
        movement();
        std::cout<<std::size(wild::hud::micro::styles)<<" interactive events, holds, taps and sweeps passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr<<e.what()<<'\n';
        return 1;
    }
}
