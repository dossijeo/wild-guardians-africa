#include "world-items-json.h"
#include <cmath>
#include <iostream>
#include <stdexcept>
using J = nlohmann::json;

float WorldFrame::heightAt(float x, float) const { return 2.f + x * .1f; }
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
static J wall(float x, const char *material, const char *status, int hp, bool gate = false,
              float scaleX = 1) {
    return {{"kind", "wall"}, {"status", status}, {"material", material}, {"hp", hp},
            {"maxHp", 100},   {"gate", gate},     {"baseScaleX", scaleX}, {"x", x},
            {"z", 1},         {"yaw", .3}};
}
static bool nearValue(float a, float b) { return std::abs(a - b) < 1e-5f; }
static bool same(const WorldItem &a, const WorldItem &b) {
    return a.mesh == b.mesh && nearValue(a.x, b.x) && nearValue(a.y, b.y) && nearValue(a.z, b.z) &&
           nearValue(a.scale, b.scale) && nearValue(a.yaw, b.yaw) && nearValue(a.radius, b.radius) &&
           nearValue(a.scaleX, b.scaleX);
}
int main() {
    try {
        J villages = J::array({{{"buildings", J::array({J{{"key", "h0"}, {"x", 5}, {"z", 3}, {"radius", 2.5}},
                                                        J{{"key", "off"}, {"x", 200}, {"z", 0}}})}},
                               {{"buildings", J::array({J{{"key", "h1"}, {"x", -1}, {"z", 2}}})}}});
        J structures = J::array(
            {J{{"kind", "center"}, {"status", "intact"}, {"culture", "mapungubwe"}, {"x", 0}, {"z", 0}},
             J{{"kind", "center"}, {"status", "ruined"}, {"culture", "mapungubwe"}, {"x", 1}, {"z", 0}},
             wall(2, "zarzas", "intact", 100), wall(3, "madera", "intact", 50),
             wall(4, "piedra", "intact", 100, true, 1.3f), wall(5, "reforzado", "ruined", 0, true)});
        J plants = J::array({J{{"alive", true}, {"species", "mijo"}, {"growth", 0}, {"x", 6}, {"z", 0}},
                             J{{"alive", true}, {"species", "mijo"}, {"growth", 140}, {"x", 7}, {"z", 0}},
                             J{{"alive", false}, {"species", "mijo"}, {"growth", 0}, {"x", 8}, {"z", 0}}});
        J full = {{"villages", villages}, {"structures", structures}, {"plants", plants}};
        Campaign game;
        game.snapshot = full.dump();
        WorldFrame baseline;
        populateWorld(baseline, game);

        Campaign only;
        only.snapshot = J{{"villages", villages}, {"structures", J::array()}, {"plants", J::array()}}.dump();
        WorldFrame direct;
        populateWorld(direct, only);
        check(direct.items.size() == 2, "village setup");
        for (auto material : {"zarzas","empalizada","reforzado"}) {
            auto door = wall(2,material,"intact",80,true,.91f);
            const float hingeX = std::string(material) == "zarzas" ? -.62f :
                                 std::string(material) == "empalizada" ? -.65f : -.48f;
            const float hingeZ = std::string(material) == "empalizada" ? -.2f : 0.f;
            for (int tick : {0,300000,600000}) {
                door["gateTravel"] = tick;
                WorldFrame pose;
                populatePlacedWorld(pose, J{{"structures",J::array({door})},{"plants",J::array()}});
                check(pose.items.size()==2, "gate components");
                const auto &post=pose.items[0], &leaf=pose.items[1];
                check(leaf.mesh==post.mesh+"_hoja" && nearValue(post.y,leaf.y) &&
                      nearValue(leaf.yaw,post.yaw-float(tick/600000.*1.5707963267948966)), "gate travel");
                auto hinge = [&](const WorldItem &p) {
                    const auto h=hingeX*p.scaleX*p.scale, k=hingeZ*p.scale;
                    return std::pair{p.x+h*std::cos(p.yaw)+k*std::sin(p.yaw),
                                     p.z-h*std::sin(p.yaw)+k*std::cos(p.yaw)};
                };
                const auto a=hinge(post), b=hinge(leaf);
                check(nearValue(a.first,b.first)&&nearValue(a.second,b.second),"drifting hinge");
            }
        }
        auto originalUnits = direct.items;
        J placed = {{"structures", structures}, {"plants", plants}}, unchanged = placed;
        populatePlacedWorld(direct, placed);
        check(placed == unchanged, "input changed");
        check(baseline.items.size() == 9 && direct.items.size() == 9, "expected count");
        for (size_t i = 0; i < baseline.items.size(); i++) {
            check(same(baseline.items[i], direct.items[i]), "full and parsed differ");
        }
        check(same(originalUnits[0], direct.items[0]) && same(originalUnits[1], direct.items[1]),
              "village changed");
        check(direct.items[2].mesh == "house:mapungubwe" && direct.items[3].mesh == "wall:zarzas_intacto" &&
                  direct.items[4].mesh == "wall:madera_danado" &&
                  direct.items[5].mesh == "wall:piedra_puerta" &&
                  direct.items[6].mesh == "wall:reforzado_destruido",
              "structure stages");
        check(nearValue(direct.items[5].scale, 1.4f) && nearValue(direct.items[5].scaleX, 1.3f) &&
                  nearValue(direct.items[5].yaw, .3f) && nearValue(direct.items[5].y, 2.412f),
              "gate transform");
        check(direct.items[7].mesh == "crop:mijo:1" && nearValue(direct.items[7].scale, .2f) &&
                  direct.items[8].mesh == "crop:mijo:5" && nearValue(direct.items[8].scale, 1.f),
              "plant stages");
        J expanded=placed;
        expanded["villageLayout"]=J::array();
        for (const auto &v:villages)
            for (const auto &b:v.at("buildings")) expanded.at("villageLayout").push_back(b);
        WorldFrame live;
        populatePlacedWorld(live,expanded);
        check(live.items.size()==baseline.items.size(),"expanded placement length");
        for (size_t i=0;i<live.items.size();++i)
            check(same(live.items[i],baseline.items[i]),"expanded and reloaded units differ");
        Campaign loading;
        expanded["villages"]=villages;
        loading.snapshot=expanded.dump();
        WorldFrame combined;
        populateWorld(combined,loading);
        check(combined.items.size()==baseline.items.size(),"expanded village drawn twice");
        J bad = placed;
        bad["structures"][0]["x"] = nullptr;
        bool rejected = false;
        try {
            WorldFrame f;
            populatePlacedWorld(f, bad);
        } catch (const std::exception &) {
            rejected = true;
        }
        check(rejected, "invalid transform accepted");
        J badFull = bad;
        badFull["villages"] = villages;
        Campaign invalid;
        invalid.snapshot = badFull.dump();
        rejected = false;
        try {
            WorldFrame f;
            populateWorld(f, invalid);
        } catch (const std::exception &) {
            rejected = true;
        }
        check(rejected, "full load failed to reject transform");
        std::cout << "PASS: village, structures, walls, plants and direct JSON equivalence\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
