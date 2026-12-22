#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include <iostream>
#include <stdexcept>
using J = nlohmann::json;
// Terrain sampling is deliberately isolated; populateWorld remains real.
float WorldFrame::heightAt(float, float) const { return 2.f; }
static void check(bool b, const char *why) {
    if (!b)
        throw std::runtime_error(why);
}
static J snapshot(int n) {
    J d = {{"unlocked", J::array({true, false, false, false})},
           {"enabled", J::array({true, false, false, false})},
           {"capacity", J::array({1, 2, 3, 4, 5})},
           {"cost", J::array({4, 5, 6, 7, 8})},
           {"canCenter", true},
           {"canWall", true},
           {"canBless", false},
           {"cooldown", .5},
           {"beasts", J::array({J::array({"beast", 1, 2, 1, true})})},
           {"crops", J::array()},
           {"blessings", J::array()},
           {"effects", J::array({J::array({"shield", 1, 2, 3, .1, 20})})}};
    J structure = {{"kind", "center"}, {"status", "intact"}, {"culture", "mapungubwe"}, {"x", 1}, {"z", 2}};
    J plant = {{"alive", true}, {"species", "mijo"}, {"growth", 1}, {"x", 2}, {"z", 3}};
    return {{"day", n},
            {"time", n * 110.0},
            {"nights", n - 1},
            {"money", 100 + n},
            {"energy", 3},
            {"workers", 1},
            {"wages", J::array({40, 30})},
            {"hiring", false},
            {"center", true},
            {"extra", false},
            {"raid", n > 1},
            {"defense", d},
            {"elapsed", n * .05},
            {"actors", J::array({J::array({"worker", "olderMale", "walk", n, 0, 0, .2, 0})})},
            {"palettes", J::array()},
            {"gesture", nullptr},
            {"placed", {{"structures", J::array({structure})}, {"plants", J::array({plant})}}},
            {"pauses", J::array({"hiring"})},
            {"result", "victory"},
            {"note", "rejected"},
            {"save", "SHOULD_NOT_WRITE"},
            {"error", "SHOULD_NOT_THROW"},
            {"cues", J::array({"ui_buy"})},
            {"waterAudio", J::array({{{"kind", "can-start"}}})},
            {"tutorial", {{"profileRecords", J::array({"basic.complete"})}}}};
}
int main() {
    try {
        SDL_SetMainReady();
        SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy");
        check(SDL_Init(0), SDL_GetError());
        Campaign game;
        WorldFrame frame;
        frame.items.emplace_back().mesh = "unit:village";
        WorldControls controls;
        auto &hud = controls.live;
        hud.message = "keep";
        hud.busy = true;
        hud.saveConfirmation = true;
        hud.paused = false;
        LiveWorld world;
        VisualPublication pub;
        check(pub.begin(1), "begin");
        check(pub.publish(1, 1, snapshot(1).dump()), "publish first");
        auto first = pub.read(1);
        check(world.projectPublished(game, frame, controls, pub, first, 1), "project first");
        world.interpolatePublished(frame, 1);
        check(game.day == 1 && game.money == 101 && world.actors().size() == 1 && world.actors()[0].x == 1,
              "first visual");
        check(pub.publish(1, 2, snapshot(2).dump()) && pub.publish(1, 3, snapshot(3).dump()),
              "publish skipped");
        auto latest = pub.read(1);
        check(world.projectPublished(game, frame, controls, pub, latest, 1), "project latest");
        world.interpolatePublished(frame, 1);
        check(game.day == 3 && game.money == 103 && game.workers == 1 && game.plants == 1 &&
                  game.buildings == 1,
              "HUD latest");
        check(frame.items.size() == 3 && frame.items.front().mesh == "unit:village" && frame.night > 0 &&
                  hud.raid && hud.beasts.size() == 1 && world.worldEffects().size() == 1,
              "scene latest");
        check(world.actors().size() == 1 && world.actors()[0].x == 3, "actor latest");
        check(!world.projectPublished(game, frame, controls, pub, latest, 1) &&
                  !world.projectPublished(game, frame, controls, pub, first, 1),
              "duplicates and stale");
        check(!world.projectPublished(game, frame, controls, pub, latest, 2), "mixed session");
        check(hud.message == "keep" && hud.busy && hud.saveConfirmation && !hud.paused &&
                  !world.sessionStopped() && world.waterStats().active == 0 && !world.reading.view(),
              "visual replay caused effects");
        check(pub.close(1) && pub.begin(2) && pub.publish(2, 1, snapshot(4).dump()), "new session");
        check(!world.projectPublished(game, frame, controls, pub, latest, 1),
              "retired publication before new view");
        frame.items.clear();
        check(world.projectPublished(game, frame, controls, pub, pub.read(2), 2) && game.day == 4,
              "new session view");
        check(!world.projectPublished(game, frame, controls, pub, latest, 1), "old session reused");
        world.interpolatePublished(frame, 0);
        check(world.actors().size() == 1 && world.actors().front().x == 4 && frame.items.size() == 2,
              "Previous campaign leaked into first pose");
        world.shutdown();
        SDL_Quit();
        std::cout << "PASS: skipped, duplicate and session views without effects\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
