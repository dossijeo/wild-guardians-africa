#include "guardian-summon.h"
#include "defense-effects.h"
#include "spell-overlay.h"
#include "animal-strike-view.h"
#include "guardian-ritual.h"
#include "guardian-vortex.h"
#include "cast-source.h"
#include "cast-expression.h"
#include "awakening-roots.h"
#include "defense-view.h"
#include <fstream>
#include <iostream>
#include <limits>
#include <stdexcept>
using nlohmann::json;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
static void rootPresentation() {
    using namespace wild::roots;
    json rows=json::array({json::array({"blessing",0,0,.75,.1,10,"plant-15",1.,0.})});
    json plants=json::array();
    for (auto id:{7,8,9,5,3,4,2,1,6}) {
        const double x[]={0,-1,1,1.5,-1.6,1.9,.4,-2,2.05,2.051};
        plants.push_back(json::array({"plant-"+std::to_string(id),x[id],0,.55,id!=6}));
    }
    json sdl={{"defense",{{"crops",plants}}}},web={{"hud",sdl}};
    std::vector<WorldEffect> items;
    auto publish=[&](const json &state,double t) {
        check(readDefenseEffects(rows,[](float,float){return 1.f;},items,&state,t),"root rows");
        check(items.size()==1 && items.front().roots,"missing root plan");
        return items.front().roots;
    };
    const auto at=publish(sdl,12);
    std::reverse(web["hud"]["defense"]["crops"].begin(),web["hud"]["defense"]["crops"].end());
    check(at->neighbors.size()==6 && same(at,publish(web,12)),"nondeterministic root recipients");
    int i=0;
    for (auto id:{1,2,3,4,5,7})
        check(at->neighbors[i++].id=="plant-"+std::to_string(id),"root ordering or eligibility");
    auto edge=plan(rows[0],{{"a",2.05,0},{"b",2.051,0},{"c",0,0}},12);
    check(edge->neighbors.size()==1 && edge->neighbors.front().id=="a","root radius");
    Ground cache;
    std::vector<DefenseVertex> v;
    auto draw=[&] {
        v.clear();
        cache.append(v,items,DefenseTerrain{},WorldCamera{});
    };
    draw();check(v.empty(),"roots before pulse");
    rows[0][8]=1;
    publish(web,12.1);
    draw();check(v.empty(),"initial root fade");
    publish(web,12.425);
    draw();
    check(v.size()==(7*24+6*12+12*16)*6 && v[0].a>.33f && v[0].a<.42f,"root fade or shape");
    const auto alpha=v[0].a;
    draw();check(v[0].a==alpha,"paused root changed");
    // Sampled from awakeningRootPaths for the same plant IDs.
    auto mid=[&](int segment,bool z=false) {
        const auto &a=v[segment*6],&b=v[segment*6+1];
        return z?(a.z+b.z)*.5f:(a.x+b.x)*.5f;
    };
    check(std::abs(mid(0)-.620319f)<1e-5f && std::abs(mid(24*2+6,true)-.103536f)<1e-5f &&
          std::abs(mid(7*24+6*12+4)-1.377831f)<1e-5f,"root paths differ from reference");
    const auto full=v.size();
    publish(web,13);draw();
    check(v.front().a>.68f && v.front().y>1,"root height");
    sdl["defense"]["crops"]=json::array();
    cache.invalidate();
    publish(sdl,14);draw();
    check(v.size()==full,"abrupt beneficiary loss");
    publish(sdl,14.4);draw();
    check(v.size()>full,"missing crossfade");
    publish(sdl,14.7);draw();
    check(v.size()==(24+12*16)*6,"lingering beneficiary");
    rows[0][8]=.5;
    publish(sdl,15);draw();
    check(v[0].a<.42f,"removed blessing");
    rows[0][8]=1;
    rows[0][7]=0;
    rows[0][6]="wall-7";
    check(publish(web,16)->neighbors.empty(),"wall granted a crop ring");
    draw();check(v.size()==10*16*6,"restored wall");
}
static void ritualPresentation() {
    using namespace wild;
    auto ground=[](float,float){return 1.f;};
    json g={{"kind","awakening"},{"at",40.},{"targetId","plant-1"},{"yaw",.2},{"radius",1.3},
            {"origin",{{"x",5},{"y",4},{"z",3}}},{"contact",{{"x",7},{"y",1.2},{"z",3}}},
            {"arc",{{"x",0},{"y",2},{"z",-2}}}};
    WorldActor a;
    WorldEffect cast;
    auto sample=[&](double t) {
        check(readGuardianSummon(g,40.+t,ground,true,a,cast),"ritual read");
    };
    sample(-.01); check(a.id.empty(),"early ritual");
    sample(1.0);
    check(a.clip=="Spell_Awakening" && cast.kind=="cast-awakening" && a.y>4 && cast.radius==1.3f,
          "missing ritual actor");
    const auto focus=acting::castExpression(a.clip,a.time);
    check(focus.weight("focus")==.25f && focus.weight("blink_L")==1.f,"ritual focus");
    std::vector<WorldActor> rows{a};
    auto source=render::CastSource::published(rows);
    check(source.faceRitual(rows,5.f,9.f) && rows.front().yaw==0,"camera-facing ritual");
    std::array<guardian::RitualPoint,2> hands{{{4,4,3},{6,4,3}}};
    std::vector<DefenseVertex> leaves;
    guardian::ritualLeaves(leaves,a,cast,hands);
    check(leaves.size()==48*8*2*6,"expected all 48 leaves");
    for (const auto &v:leaves)
        check(std::isfinite(v.x+v.y+v.z) && v.a>0 && v.a<=1,"invalid leaf");
    leaves.clear();
    cast.reducedMotion=true;
    guardian::ritualLeaves(leaves,a,cast,hands);
    check(leaves.empty(),"reduced-motion leaves");
    sample(2.04999); check(defenseGeometry({cast},{}).empty(),"early pulse");
    sample(2.05); check(defenseGeometry({cast},{}).size()==32*5*6,"missing pulse");
    sample(2.35);
    float vp[16]{};
    const auto halo=defense::guardianVortex(a,vp,false,1280,720);
    check(halo.tint[1]==1 && halo.tint[3]<2.2f && halo.tint[3]==halo.origin[3],"short ritual vortex");
    sample(2.55); check(defenseGeometry({cast},{}).empty(),"expired pulse");
    sample(2.79999); check(!a.id.empty(),"early dismissal");
    sample(2.8); check(a.id.empty(),"ritual did not expire");
    g["arc"]["x"]=100;
    check(!readGuardianSummon(g,41,ground,true,a,cast),"invalid bend accepted");
}
static void blessingPresentation() {
    WorldEffect e{"blessing",3,5,-4,.75f,.6f,10.f};
    e.blessingSeed=17;
    e.blessingWeight=0;
    check(defenseGeometry({e},{}).empty(),"hidden blessing");
    e.blessingWeight=1;
    const auto wall=defenseGeometry({e},{});
    check(wall.size()==16*6 && wall.front().age==-2.f,"wall blessing");
    e.reducedMotion=true;
    const auto fixedWall=defenseGeometry({e},{});
    check(fixedWall.front().y>e.y+.55f && fixedWall.back().y>e.y+1.6f &&
          fixedWall.front().x!=fixedWall[6].x,"wall sparks clear the fence");
    e.reducedMotion=false;
    e.blessingHeight=1.5f;
    std::vector<DefenseVertex> crop;
    buildDefenseGeometry({e},DefenseTerrain{},crop,1440,900);
    check(crop.size()==19*6 && crop[16*6].age==-3.f && crop[18*6].y>crop[16*6].y &&
          crop[16*6].nx==1.f/1440 && crop[16*6].ny==1.f/900,"crop halo");
    e.blessingWeight=.5f;
    auto faded=defenseGeometry({e},{});
    check(faded[16*6].a==.5f*crop[16*6].a,"halo fade");
    // plant-19 at 603.25 and 606.25 seconds, sampled modulo ten.
    e.blessingWeight=1;
    e.blessingSeed=19;
    e.age=3.25f;
    const auto normal=defenseGeometry({e},{});
    e.reducedMotion=true;
    const auto still=defenseGeometry({e},{});
    const auto paused=defenseGeometry({e},{});
    e.age=6.25f;
    const auto later=defenseGeometry({e},{});
    e.reducedMotion=false;
    const auto moving=defenseGeometry({e},{});
    check(still.size()==19*6 && paused.size()==still.size() && later.size()==still.size() &&
          normal.size()==still.size() && moving.size()==still.size(),"blessing pulse population");
    check(std::abs(still[0].a-.593332f)<.0002f && std::abs(later[0].a-.948984f)<.0002f,
          "reduced motion froze the light clock");
    for (size_t j=0;j<still.size();++j)
        check(still[j].x==later[j].x && still[j].y==later[j].y && still[j].z==later[j].z &&
              still[j].a==paused[j].a && still[j].a==normal[j].a && later[j].a==moving[j].a,
              "blessing motion and light clock must be independent");
}
static void animalPresentation() {
    auto ground=[](float,float){return 1.f;};
    using wild::render::readAnimalStrikes;
    for (const auto &d:wild::strike::definitions) {
        std::vector<WorldEffect> sdl,web;
        auto publish=[&](double t,bool blocked=false){
            const auto row=json::array({"attack-7",std::string(d.species),2.,3.,1.4,t,blocked});
            const json defense={{"animalStrikes",json::array({row})}};
            sdl.clear();
            web.clear();
            check(readAnimalStrikes(json{{"defense",defense}},ground,sdl) &&
                  readAnimalStrikes(json{{"hud",{{"defense",defense}}}},ground,web) &&
                  sdl.size()==1 && web.size()==1 && sdl[0].kind==d.kind && web[0].kind==d.kind &&
                  sdl[0].age==web[0].age && sdl[0].strikeYaw==web[0].strikeYaw &&
                  sdl[0].blocked==blocked && web[0].blocked==blocked,"strike transport");
            auto a=defenseGeometry(sdl,{}),b=defenseGeometry(web,{});
            check(a.size()==b.size() && a.size()<=1536 && a.size()%3==0,"strike mesh budget");
            for (size_t j=0;j<a.size();++j)
                check(a[j].x==b[j].x && a[j].y==b[j].y && a[j].z==b[j].z &&
                      a[j].a>=0 && a[j].a<=1,"strike sample stability");
            return a.size();
        };
        check(publish(.1)>0,"warning");
        if(d.species=="rhino" || d.species=="warthog") {
            json row=json::array({"attack-7",std::string(d.species),2.,3.,1.4,.1,false,1.25});
            std::vector<WorldEffect> clipped;
            check(readAnimalStrikes(json{{"hud",{{"defense",{{"animalStrikes",json::array({row})}}}}}},ground,clipped)
                  && clipped.size()==1 && clipped.front().chargeLength==1.25f,"charge length transport");
            for(bool reduced:{false,true}) {
                clipped.front().reducedMotion=reduced;
                const auto mesh=defenseGeometry(clipped,{});
                check(!mesh.empty(),"dry charge missing");
                for(const auto &v:mesh) {
                    const float forward=(v.x-2)*std::cos(1.4f)-(v.z-3)*std::sin(1.4f);
                    check(forward>=-1.251f && forward<=.001f,"charge outside dry segment");
                }
            }
            clipped.front().chargeLength=0;
            check(defenseGeometry(clipped,{}).empty(),"charge across water");
            row[7]=-1;
            check(!readAnimalStrikes(json{{"defense",{{"animalStrikes",json::array({row})}}}},ground,clipped),
                  "invalid charge length");
        }
        for (int speed:{1,5}) {
            for (int frame=0;frame<3;++frame)
                check(publish(d.contact+(frame+.5)*speed/30.,true)>0,"missed confirmed strike");
        }
        publish(d.contact+.1);
        sdl[0].reducedMotion=true;
        auto still=defenseGeometry(sdl,{});
        sdl[0].age+=.2f;
        auto later=defenseGeometry(sdl,{});
        check(!still.empty() && still.size()==later.size() && still[0].x==later[0].x &&
              still[0].z==later[0].z && still[0].a==later[0].a,"moving reduced strike");
        sdl[0].age=sdl[0].duration;
        check(defenseGeometry(sdl,{}).empty(),"expired strike");
    }
    const auto row=json::array({"attack-7","hyena",2,3,1.4,.2,false});
    const json duplicate={{"defense",{{"animalStrikes",json::array({row,row})}}}};
    std::vector<WorldEffect> out;
    check(!readAnimalStrikes(duplicate,ground,out) && out.empty(),"replayed attack");
}
static void spellPresentation() {
    struct Hud {
        std::string name;
        std::uint32_t color = 0;
        int draws = 0, opacity = 0;
        void sprite(const char *id, int x, int y, int w, int h, std::uint32_t rgba) {
            check(++draws <= 3 && !x && !y && w == 800 && h == 480, "unbounded or partial overlay");
            name = id;
            color = rgba;
            opacity += rgba & 255;
            check(opacity <= 256, "stacked flash");
        }
    };
    wild::render::SpellOverlay overlay;
    auto draw = [&](double now, bool blocked = false) {
        Hud hud;
        overlay.draw(hud, 800, 480, blocked, now);
        return hud;
    };
    overlay.observe("multiply", 5, 0); // Active gesture restored with its checkpoint.
    overlay.observe("multiply", 5, .2);
    check(draw(.2).name.empty() && draw(.8).name.empty(), "restored cast replay");
    overlay.observe("growth", 10, 1);
    check(draw(1).name.empty() && draw(1.05).color > 0xffffff00u &&
          draw(1.05).color < 0xffffffffu, "growth fade in");
    check(draw(1.55).opacity == 128 && draw(2.1).opacity == 255, "slow entrance");
    overlay.observe("growth", 11, 2.2);
    check(draw(2.2).opacity == 255 && draw(2.3).draws == 1, "same spell restarted");
    overlay.observe("shield", 12, 2.4);
    check(draw(2.4).name == "juice-growth" && draw(2.95).draws == 2 &&
          draw(2.95).opacity >= 254, "crossfade lost intensity");
    overlay.observe("multiply", 13, 3.);
    check(draw(3.).opacity >= 254 && draw(3.25).draws == 3 &&
          draw(4.2).name == "juice-multiply" && draw(4.2).draws == 1, "interrupted blend");
    const int fading = draw(7.1).opacity;
    overlay.observe("multiply", 14, 7.1);
    check(fading > 0 && fading < 255 && draw(7.1).opacity == fading &&
          draw(8.3).opacity == 255, "tail restart");
    overlay.observe("multiply", 14, 10);
    overlay.observe("attack", 15, 11);
    check(draw(12.1).name.empty() && draw(12.5).name.empty(), "late repeat or attack overlay");
    overlay = {};
    overlay.observe({}, -1, 0);
    overlay.observe("shield", 14, 5);
    check(draw(5, true).name.empty() && draw(6).name.empty() && draw(7).name == "juice-shield",
          "pending shield");
    check(draw(7, true).name.empty() && draw(7.5).name.empty(), "modal cancel");
    overlay.observe("multiply", 15, 8);
    check(draw(14).name.empty() && draw(15).name.empty(), "stale pending overlay");
    overlay = {};
    overlay.observe({}, -1, 0);
    overlay.observe("multiply", 0, 0);
    draw(0);
    check(draw(.5).name == "juice-multiply" && draw(4.5).opacity > 0 && draw(5).name.empty(), "fresh session");
    for (bool grow : {false, true}) {
        WorldEffect e{grow ? "growth" : "multiply", 3, 5, -4, .65f, 4.f, grow ? 30.f : 15.f};
        const auto first = defenseGeometry({e}, {});
        check(!first.empty() && first.size() <= 768 && first.size()%3 == 0, "crop mesh budget");
        int arms[2]{};
        for (const auto &v : first) {
            check(std::hypot(v.x-e.x, v.z-e.z) < .85f && v.y >= e.y && v.y < e.y+2.25f &&
                  v.a >= 0 && v.a <= 1, "vortex outside plant");
            if (v.y > e.y+1 && v.a > .5f) ++arms[v.x > e.x];
        }
        check(arms[0] && arms[1], "missing raised ribbons after guardian expiry");
        e.age += .25f; // One 50 ms frame at x5.
        const auto next = defenseGeometry({e}, {});
        check(first.size() == next.size() && first[384].x != next[384].x, "stationary vortex");
        e.reducedMotion = true;
        const auto still = defenseGeometry({e}, {});
        e.age += 1;
        const auto later = defenseGeometry({e}, {});
        check(still.size() == 624 && later.size() == still.size(), "reduced particle count");
        for (size_t i = 0; i < still.size(); ++i)
            check(still[i].x == later[i].x && still[i].y == later[i].y && still[i].z == later[i].z,
                  "reduced motion spins");
        e.age = e.duration;
        check(defenseGeometry({e}, {}).empty(), "expired crop vortex");
    }
}
int main(int argc, char **argv) {
    try {
        spellPresentation();
        ritualPresentation();
        rootPresentation();
        blessingPresentation();
        animalPresentation();
        WorldActor a;
        WorldEffect e;
        int calls = 0;
        auto height = [&](float x, float z) {
            ++calls;
            return x + z;
        };
        const char *kinds[] = {"shield", "growth", "multiply", "attack"};
        const char *clips[] = {"Spell_Shield", "Spell_Grow", "Spell_Multiply", "Spell_Attack"};
        for (int i = 0; i < 4; i++) {
            json g = {{"at", 1000000000.125},
                      {"kind", kinds[i]},
                      {"origin", nullptr},
                      {"contact", {{"x", 6}, {"y", 4}, {"z", 9}}}};
            check(readGuardianSummon(g, 1000000000.375, height, true, a, e), "valid");
            check(a.id == "summoned-guardian" && a.model == "guardian" && a.clip == clips[i], "identity");
            check(a.x == 4 && a.z == 11 && a.y == 17.25f && a.scale == 2.4f && a.time == .25f && a.castActing,
                  "actor values");
            check(a.yaw == std::atan2(2.f, -2.f) && e.kind == std::string("cast-") + kinds[i] && e.x == a.x &&
                      e.y == a.y && e.z == a.z && e.radius == 1 && e.age == .25f && e.duration == 2.2f &&
                      e.toX == 6 && e.toY == 4 && e.toZ == 9,
                  "effect");
            g["origin"] = {{"x", 1}, {"y", 8}, {"z", 2}};
            const int before = calls;
            check(readGuardianSummon(g, 1000000000.375, height, false, a, e), "origin");
            check(calls == before && a.x == 1 && a.y == 8 && a.z == 2 && !a.castActing, "origin values");
            check(readGuardianSummon(g, 1000000000.125 + 2.2, height, false, a, e) && a.id.empty(), "expiry");
            check(readGuardianSummon(g, 1000000000.0, height, false, a, e) && a.id.empty(), "future");
            // The actor and the effect share a float clock. At 7.5 s the
            // double subtraction 9.7 - 7.5 is just short of the deadline.
            for (double start : {0.,7.5,31.25,240.,1000000000.125}) {
                g["at"]=start;
                check(readGuardianSummon(g,start+2.199999,height,true,a,e) &&
                      !a.id.empty() && a.time==e.age && e.age<e.duration,"early cast expiry");
                check(readGuardianSummon(g,start+2.2,height,true,a,e) &&
                      a.id.empty() && e.kind.empty(),"cast visible at deadline");
            }
        }
        // Mapungubwe roof in the shield shot. The work centre spans the
        // regular summon point. A lateral opening is available behind it.
        {
            wild::CameraObstacles catalog;
            std::vector<WorldItem> items={{"house:mapungubwe",83,.012f,0}};
            const float roof[][3]={{-4.155f,0,-2.039f},{4.155f,2.481f,2.039f}};
            catalog.add(items[0].mesh,roof,2,sizeof roof[0]);
            SummonSite site{&catalog,&items};
            json g={{"kind","shield"},{"at",8.},{"origin",nullptr},{"contact",{{"x",83},{"y",0},{"z",-2}}}};
            auto flat=[](float,float){return 0.f;};
            for (double t : {8.,8.125,8.5,9.,10.19}) {
                check(readGuardianSummon(g,t,flat,true,a,e,site),"roof summon");
                check(a.x==81 && a.z==-4 && a.y==2.25f && a.yaw==std::atan2(2.f,2.f) &&
                      a.x==e.x && a.y==e.y && a.z==e.z && e.toX==83 && e.toZ==-2 &&
                      e.toY==0 && e.age==a.time,"roof clearance or cast target");
            }
            auto edge=[](float x,float z){return x==81 && z==0 ? 0.f : NAN;};
            check(readGuardianSummon(g,8.,edge,false,a,e,site) && a.y>3.84f && a.y==e.y,
                  "missing edge samples lost roof lift");
            g["origin"]={{"x",81},{"y",2},{"z",0}};
            check(readGuardianSummon(g,8.,flat,true,a,e,site) && a.x==81 && a.y==2 && a.z==0,
                  "explicit origin changed");
            g["origin"]=nullptr;
            items.clear();
            check(readGuardianSummon(g,8.,flat,true,a,e,site) && a.x==81 && a.y==2.25f && a.z==0,
                  "absent roof changed a cast");
        }
        json ground = {
            {"at", 1}, {"kind", "shield"}, {"origin", nullptr}, {"contact", {{"x", 6}, {"y", 4}, {"z", 9}}}};
        auto missing = [](float, float) { return std::numeric_limits<float>::quiet_NaN(); };
        check(readGuardianSummon(ground, 1, missing, false, a, e) && a.id.empty(), "missing terrain");
        check(readGuardianSummon(nullptr, 1, height, false, a, e) && a.id.empty(), "null");
        check(readGuardianSummon(ground, 1, height, false, a, e), "setup");
        auto bad = ground;
        bad["kind"] = "unknown";
        check(!readGuardianSummon(bad, 1, height, false, a, e) && a.id == "summoned-guardian" &&
                  e.kind == "cast-shield",
              "invalid atomic");
        bad = ground;
        bad["contact"]["x"] = "invalid";
        check(!readGuardianSummon(bad, 1, height, false, a, e), "bad coordinate");
        bad = ground;
        bad["origin"] = {{"x", 0}, {"y", 1}};
        check(!readGuardianSummon(bad, 1, height, false, a, e), "bad origin");
        bad = ground;
        bad["at"] = std::numeric_limits<double>::quiet_NaN();
        check(!readGuardianSummon(bad, 1, height, false, a, e), "bad clock");
        if (argc > 1) {
            std::ifstream in(argv[1]);
            check(bool(in), "real input");
            json real;
            in >> real;
            for (auto &sample : real) {
                auto g = sample.at("gesture");
                check(readGuardianSummon(g, sample.at("elapsed").get<double>(), height, true, a, e) &&
                          !a.id.empty(),
                      "real gesture");
                check(e.kind == "cast-" + g.at("kind").get<std::string>(), "real kind");
            }
        }
        std::cout << "guardian summon release tests passed\n";
        return 0;
    } catch (const std::exception &ex) {
        std::cerr << ex.what() << '\n';
        return 1;
    }
}
