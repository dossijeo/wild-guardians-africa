#include "world-placement-json.h"
#include <cstdio>
#include <limits>
using Json = nlohmann::json;

int main() {
    // A partially resident field and a wide gate exercise both desktop and web transforms.
    const Json center = {
        {"kind", "center"}, {"status", "intact"}, {"culture", "mapungubwe"}, {"x", 1}, {"z", 2}};
    const Json gate = {{"kind", "wall"}, {"status", "intact"}, {"material", "piedra"}, {"hp", 100},
                       {"maxHp", 100},   {"gate", true},       {"baseScaleX", 1.3},    {"x", 3},
                       {"z", 2},         {"yaw", .3}};
    const Json plant = {{"x", 4}, {"z", 2}, {"species", "maiz"}, {"growth", 0}, {"alive", true}};
    Json state = {{"structures", Json::array({center, gate})}, {"plants", Json::array({plant})}};
    auto field = [](float x, float) { return x == 4 ? std::numeric_limits<float>::quiet_NaN() : 5.f; };
    std::vector<WorldItem> items{{"previous"}};
    if (!wild::placeWorld(items, state, false, 0, 0, field) || items.size() != 3 ||
        items[0].mesh != "previous" || items[1].mesh != "house:mapungubwe" || items[1].y != 5.012f ||
        items[2].mesh != "wall:piedra_puerta" || items[2].scale != 1.4f || items[2].scaleX != 1.3f)
        return 1;
    auto rejected = [&] {
        return !wild::placeWorld(items, state, false, 0, 0, field) && items.size() == 3 &&
               items[0].mesh == "previous" && items[2].mesh == "wall:piedra_puerta" &&
               items[2].scaleX == 1.3f;
    };
    state["plants"][0]["species"] = "invalid";
    if (!rejected())
        return 2;
    state["plants"] = Json::array();
    state["structures"][1]["baseScaleX"] = 0;
    if (!rejected())
        return 3;
    state["structures"][1]["baseScaleX"] = nullptr;
    if (!rejected())
        return 4;
    state["structures"] = Json::array();
    state.erase("plants");
    if (!rejected())
        return 5;
    std::puts("PASS placement and rollback without exceptions");
}
