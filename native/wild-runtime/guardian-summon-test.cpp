#include "guardian-summon.h"
#include <fstream>
#include <iostream>
#include <limits>
#include <stdexcept>
using nlohmann::json;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
int main(int argc, char **argv) {
    try {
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
