#include "campaign/receiver-effects.h"
#include "defense-effects.h"
#include "receiver-view.h"
#include "world-placement-json.h"
#include <iostream>
#include <stdexcept>

using J=nlohmann::json;
using wild::campaign::presentation::ReceiverEffects;
using wild::render::readReceiverEffects;
static void check(bool passed,const char *reason) {
    if (!passed) throw std::runtime_error(reason);
}
static J sample(ReceiverEffects &owner,const J &game,const J &events={}) {
    J reply={{"defense",J::object()},{"placed",{{"structures",game.at("structures")},{"plants",J::array()}}}};
    owner.publish(reply,game,events,3.2);
    return J::parse(reply.dump());
}
static float ground(float x,float z) { return 1+.08f*x-.11f*z; }
struct Slope { float height(float x,float z,float) const {return ground(x,z);} };
static std::vector<DefenseVertex> draw(const J &reply,bool animated=true) {
    std::vector<WorldEffect> sdl,web;
    check(readReceiverEffects(reply,ground,animated,sdl),"SDL envelope");
    check(readReceiverEffects(J{{"hud",{{"defense",reply.at("defense")}}}},ground,animated,web),"WebGPU envelope");
    std::vector<DefenseVertex> a,b;
    buildDefenseGeometry(sdl,Slope{},a);
    buildDefenseGeometry(web,Slope{},b);
    check(a.size()==b.size() && a.size()%3==0 && a.size()<=6500,"mesh budget");
    for (size_t j=0;j<a.size();++j) {
        const auto &p=a[j],&q=b[j];
        check(p.x==q.x && p.y==q.y && p.z==q.z && p.r==q.r && p.g==q.g && p.b==q.b &&
              p.a==q.a && p.a>=0 && p.a<=1 && std::isfinite(p.x+p.y+p.z),"bad or divergent vertex");
    }
    return a;
}
int main() {
    try {
        J game={{"elapsed",10.},{"structures",J::array()}};
        J wall={{"kind","wall"},{"material","zarzas"},{"x",1},{"z",2},{"gate",true},
                {"baseScaleX",1.3},{"yaw",1.5707963267948966}};
        J p={{"version",1},{"elapsed",10.},{"target",wall},{"animal",{{"x",4},{"z",2}}},{"shield",nullptr}};
        J hit={{"type","AnimalLogicalHit"},{"attackId","attack-3"},{"presentation",p}};
        J miss=hit;miss["type"]="AnimalLogicalMiss";
        ReceiverEffects owner;
        check(draw(sample(owner,game,J::array({miss}))).empty(),"miss emitted contact");
        for (auto material:{"zarzas","empalizada","reforzado","adobe","piedra"}) {
            ReceiverEffects fresh;
            hit["presentation"]["target"]["material"]=material;
            auto reply=sample(fresh,game,J::array({hit,hit}));
            auto &rows=reply.at("defense").at("receiverHits");
            const double gate=material==std::string("reforzado")?1.6:
                (material==std::string("adobe") || material==std::string("piedra"))?1.4:1.;
            check(rows.size()==1 && rows[0][1]==wild::receiver::material(material) &&
                  std::abs(rows[0][2].get<double>()-(1+.22*gate))<1e-8,"gate face");
            check(!draw(reply).empty() && sample(fresh,game)==reply,"fresh or paused wall");
            game["elapsed"]=10.15;
            auto moving=sample(fresh,game);
            check(!draw(moving).empty() && draw(moving,false)[0].x==draw(reply,false)[0].x,"motion reduction");
            game["elapsed"]=12.49;
            check(!draw(sample(fresh,game)).empty(),"missing settled chips");
            game["elapsed"]=13.;
            check(draw(sample(fresh,game)).empty(),"stale material");
            game["elapsed"]=10.;
        }
        hit["presentation"]["shield"]={{"x",1},{"z",2},{"radius",3.3}};
        auto shield=sample(owner,game,J::array({hit}));
        auto &rows=shield.at("defense").at("receiverHits");
        check(rows.size()==1 && rows.front()[1]=="receiver-block" && rows.front()[4]==2 &&
              std::abs(rows.front()[2].get<double>()-1.-3.3*std::sqrt(1-std::pow(.86/1.98,2)))<1e-8,
              "shield surface or leaked material");
        check(!draw(shield).empty(),"lost shield flash");
        game["elapsed"]=10.25;
        check(!draw(sample(owner,game)).empty(),"lost ripples");
        ReceiverEffects restored;
        check(draw(sample(restored,game)).empty(),"replayed hit after loading");
        game["elapsed"]=10.9;
        check(draw(sample(owner,game)).empty(),"expired shield");
        rows.push_back(rows[0]);
        std::vector<WorldEffect> out;
        check(!readReceiverEffects(shield,ground,true,out) && out.empty(),"duplicate receiver");
        rows.erase(1);rows.front()[4]=0;
        check(!readReceiverEffects(shield,ground,true,out) && out.empty(),"malformed receiver");

        game["structures"].push_back({{"id","structure-1"},{"kind","center"},{"status","intact"},
            {"culture","mapungubwe"},{"x",1},{"z",2},{"hp",600},{"maxHp",600}});
        auto &center=game["structures"].front();
        check(draw(sample(owner,game)).empty(),"healthy center");
        center["hp"]=540;
        check(!draw(sample(owner,game)).empty(),"missing smoke");
        center["hp"]=125;center["status"]="collapsing";
        float previous=100;
        for (int i=0;i<32;++i) {
            center["transitionMicros"]=3200000-100000*i;
            game["elapsed"]=11.+.1*i;
            auto reply=sample(owner,game);
            ReceiverEffects resume;
            check(reply==sample(resume,game),"collapse restarted");
            std::vector<WorldItem> items;
            check(wild::placeWorld(items,reply.at("placed"),false,0,0,ground) && items.size()==1 &&
                  items[0].y<previous && !draw(reply).empty(),"collapse placement or particles");
            previous=items[0].y;
        }
        center["status"]="ruined";center["hp"]=0;center["transitionMicros"]=0;
        game["elapsed"]=14.2;
        J ruin={{"type","StructureRuined"},{"targetId","structure-1"},{"structureKind","center"},{"simulationTime",14.2}};
        auto tail=sample(owner,game,J::array({ruin}));
        auto settled=sample(restored,game);
        check(!draw(settled).empty() && draw(tail).size()>draw(settled).size(),"lost ruin or burst");
        game["elapsed"]=20.;
        check(sample(owner,game)==settled,"terminal particles did not settle");
        game["structures"].clear();
        check(draw(sample(owner,game)).empty(),"debris after rebuild");
        std::cout<<"PASS 5 materials, shield, miss, expiry, 32 collapse samples, smoke, ash, reload, SDL/WebGPU\n";
    } catch (const std::exception &error) {
        std::cerr<<error.what()<<"\n";
        return 1;
    }
}
