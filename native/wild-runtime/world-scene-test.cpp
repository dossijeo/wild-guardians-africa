#include "world-instances.h"
#include <iostream>
#include <stdexcept>
#include <limits>
void check(bool x, const char *s) {
    if (!x)
        throw std::runtime_error(s);
}
bool near(float a, float b) { return std::abs(a - b) < 1e-5f; }
struct Recording {
    std::string calls;
    WorldActor guide;
    bool stopAtWater = false;
    bool sky() { calls += "s"; return true; }
    bool terrain() { calls += "t"; return true; }
    bool contacts() { calls += "c"; return true; }
    bool props() { calls += "p"; return true; }
    bool actors() { calls += "a"; return true; }
    bool water() { calls += "w"; return !stopAtWater; }
    bool effects() { calls += "e"; return true; }
    size_t actorCount() const { return 1; }
    const WorldActor *actor(size_t) const { return &guide; }
    bool vortex(const wild::defense::GuardianVortex &, bool portrait) {
        calls += portrait ? "V" : "v";
        return true;
    }
    void beginPortrait() { calls += "["; }
    bool portrait() { calls += "P"; return true; }
    void endPortrait() { calls += "]"; }
};
void composition() {
    using namespace wild::render;
    Recording gpu;
    gpu.guide.model = "guardian";
    gpu.guide.clip = "Attack";
    auto portrait = gpu.guide;
    portrait.clip = "Tutorial_Idle";
    portrait.time = 15;
    Layers layers{true, false, false, false, false, nullptr, 1280, 720, 128, 128};
    check(compose(gpu, layers, nullptr) && gpu.calls == "s", "sky before residency");
    float vp[16]{};
    vp[0] = vp[5] = vp[10] = vp[15] = 1;
    layers.props = layers.terrain = layers.water = layers.effects = true;
    layers.portrait = &portrait;
    gpu.calls.clear();
    check(compose(gpu, layers, vp) && gpu.calls == "stcpawev[PV]", "world layer order");
    gpu.calls.clear();
    gpu.guide.time = 2.2f;
    layers.water = layers.props = false;
    check(compose(gpu, layers, vp) && gpu.calls == "stcae[PV]", "expired cast and continuous guide");
    gpu.calls.clear();
    layers.water = gpu.stopAtWater = true;
    check(!compose(gpu, layers, vp) && gpu.calls == "stcaw", "failed layer stops submission");
    wild::WorldScene scene{};
    float lamps[48]{}, bounds[4]{};
    lamps[3] = 1;
    environment(scene, {1, 42, -4, 8, .47f, 15, bounds, lamps, nullptr}, 800, 600);
    check(near(scene.lamps[3], .5f) && lamps[3] == 1 && scene.sunVP[12] == 4 &&
          scene.visual[1] == 1 && scene.fluidOffset[3] == 8, "shared dusk and unready shadow atlas");
    WorldInstance disk{1, 0, 2, 1, 0, .5f, 1, 0};
    footprints(scene, &disk, 1);
    check(near(scene.footprints[0][3], 1.52f) && scene.footprints[0][1] == 2, "contact footprint");
    std::vector<WorldActor> actors(5);
    scene.viewForward[2] = -1;
    actors[0].z = actors[2].z = -10;
    actors[1].z = 6;
    actors[3].z = -80;
    actors[4].z = -240;
    std::vector<size_t> order;
    size_t contacts = 0;
    visibleActors(scene, actors, order, [&](const auto &) { ++contacts; });
    check(contacts == 3 && order == std::vector<size_t>({3,0,2}), "culling and stable back-to-front order");
    std::vector<WorldItem> items{{"house:0"}, {"crop:maiz:1"}};
    size_t placed = 0;
    check(prepareItems(items, lamps, [&](const auto &, const auto &) { ++placed; return true; }) &&
          placed == 2 && lamps[3] > 0, "structure lighting");
    auto changes = items;
    changes[1].x = 2;
    check(sameStructures(items, changes), "crops cannot invalidate sun map");
    changes[0].x = 2;
    check(!sameStructures(items, changes), "moving house invalidates sun map");
    std::vector<WorldEffect> effects{{"growth",0,0,0,2,.755f,2},{"multiply",4,0,0,2,.755f,2}};
    const CropPulses pulses(effects);
    check(pulses.affects(items[1].mesh) && !pulses.affects(items[0].mesh) &&
          near(pulses.tag(0,0), -1) && near(pulses.tag(4,0), -3) && pulses.tag(7,0) == 0,
          "crop pulse tags");
}
int main() {
    try {
        composition();
        wild::WorldScene s{};
        s.viewForward[3] = 9;
        s.eyeNight[0] = 7;
        check(wild::setWorldView(s, 0, 0, -2, 1600, 800), "horizontal");
        float k = std::tan(20.f * 3.14159265f / 180.f);
        check(near(s.viewForward[2], -1) && near(s.viewRight[0], 2 * k) && near(s.viewUp[1], k), "axis");
        check(s.viewForward[3] == 9 && s.eyeNight[0] == 7, "unrelated fields");
        check(wild::setWorldView(s, 1, 10000, 0, 800, 800), "high pitch");
        check(near(s.viewRight[2], k) && s.viewUp[0] < 0, "orientation");
        auto saved = s;
        check(!wild::setWorldView(s, 0, 1, 0, 800, 800), "vertical");
        check(s.viewForward[0] == saved.viewForward[0], "invalid mutation");
        check(!wild::setWorldView(s, 0, 0, 0, 1, 1) &&
                  !wild::setWorldView(s, std::numeric_limits<float>::quiet_NaN(), 0, 1, 1, 1) &&
                  !wild::setWorldView(s, 0, 0, 1, 0, 1),
              "invalid inputs");
        check(wild::worldNight(0, 1) == 0 && wild::worldNight(0, 2) == 1 && wild::worldNight(300, 2) == 0 &&
                  wild::worldNight(310, 1) == 1,
              "night endpoints");
        check(wild::worldNight(300.1, 1) > 0 && wild::worldNight(.1, 2) > 0, "night interpolation");
        std::cout << "PASS world scene axes and day/night\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
