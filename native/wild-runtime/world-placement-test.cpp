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
    // Sample the same publication path as SDL and WebGPU, including direct
    // restoration into an in-flight transition. No wall clock or previous pose.
    state["plants"] = Json::array({plant});
    auto ground = [](float, float) { return 0.f; };
    for (unsigned c = 0; c < 8; ++c) {
        const std::string id(wild::render::cropIds[c]);
        const double seconds = wild::campaign::growthSeconds(id);
        state["plants"][0]["species"] = id;
        auto placeAt = [&](double t, std::string suffix) {
            items.clear();
            state["plants"][0]["growth"] = t;
            return wild::placeWorld(items, state, false, 0, 0, ground) && items.size() == 1 &&
                   items[0].mesh == "crop:" + id + ":" + suffix;
        };
        if (!placeAt(0., "1") || items[0].cropPose != (65+c)*1024 ||
            !placeAt(seconds, "5") || items[0].cropPose) return 6;
        for (unsigned i = 0; i < 4; ++i) {
            const auto &m = wild::render::cropMarks;
            const double center = (m[i] + .81*(m[i+1]-m[i])) * seconds;
            if (!placeAt(center-1.1, std::to_string(i+1)) || !placeAt(center+1.1, std::to_string(i+2)))
                return 7;
            for (int speed : {1, 5}) {
                unsigned prev = 0;
                for (int frame = 0; frame < 60/speed; ++frame) {
                    const double t = (frame+.5)*speed/60.;
                    if (!placeAt(center-1+2*t, "b" + std::to_string(i+1))) return 8;
                    const auto key = items[0].cropPose;
                    if (key <= prev || key / 1024 != 33+4*c+i ||
                        std::abs((key%1024)/1023. - t) > .00049) return 9;
                    prev = key;
                }
            }
        }
    }
    std::puts("PASS placement and rollback without exceptions");
}
