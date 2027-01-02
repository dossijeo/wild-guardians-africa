#include "actor-view.h"
#include "actor-inbetweens.h"
#include <json.hpp>
#include <cmath>
#include <fstream>
#include <iterator>
#include <cstdint>
#include <cstring>
#include <iostream>
#include <stdexcept>
#include <vector>
using J = nlohmann::json;
static void check(bool b, const char *s) {
    if (!b)
        throw std::runtime_error(s);
}
static void f64(std::vector<uint8_t> &b, double d) {
    std::uint64_t x;
    std::memcpy(&x, &d, 8);
    for (int i = 0; i < 8; i++)
        b.push_back(uint8_t(x >> (8 * i)));
}
static void f32(std::vector<uint8_t> &b, float f) {
    std::uint32_t x;
    std::memcpy(&x, &f, 4);
    for (int i = 0; i < 4; i++)
        b.push_back(uint8_t(x >> (8 * i)));
}
static const WorldActor &find(const wild::webgpu::ActorView &v, const char *id) {
    for (const auto &a : v.actors)
        if (a.id == id)
            return a;
    throw std::runtime_error("actor missing");
}
int main(int argc, char **argv) {
    try {
        wild::webgpu::ActorView v;
        auto height = [](float x, float z) { return 1.f + x * .1f + z * .01f; };
        {
            wild::webgpu::ActorView swim;
            J state={{"elapsed",12.5},{"actors",J::array({J::array({"worker-8","youngFemale","walk",1,2,0,.2})})},
                     {"immersion",{{"worker-8",J::array({3.6,1.2})}}}};
            check(swim.build(state,{},height) && find(swim,"worker-8").water.wet==1 && swim.effects.size()==1 &&
                  swim.effects.front().kind=="field-foam" && swim.effects.front().y==3.6f,"river surface");
            const auto phase=find(swim,"worker-8").water.phase;
            check(swim.build(state,{},height,true,1,true) && find(swim,"worker-8").water.phase==phase,"stroke while paused");
            state.erase("immersion");
            state["elapsed"]=15.;
            check(swim.build(state,{},height) && find(swim,"worker-8").water.wet==.5f &&
                  !find(swim,"worker-8").water.depth && swim.effects.empty(),"wet coat after leaving river");
            state["elapsed"]=17.5;
            check(swim.build(state,{},height) && !find(swim,"worker-8").water.wet,"coat did not dry");
            state["immersion"]={{"worker-8",J::array({3.6,-.2})}};
            check(!swim.build(state,{},height),"invalid channel depth");
        }
        {
            struct Floor { float heightAt(float x,float)const{return x*.5f;} } floor;
            wild::webgpu::ActorInbetweens animation;
            wild::webgpu::ActorView farm;
            farm.next.push_back({"worker-1","youngMale","walk",2,1,1,3,.1f,1,0,{}});
            farm.actors.push_back({"worker-1","youngMale","walk",2.4f,1.2f,1,-3,.14f,1,0,{}});
            animation.begin(farm,.04,1,true);
            check(animation.present(farm,floor,100) && animation.active(),"missing intermediate pose");
            const auto &a=farm.actors.front();
            check(std::abs(a.x-2.16f)<1e-5 && std::abs(a.time-.116f)<1e-5 &&
                  std::abs(a.y-1.105f)<1e-5 && std::abs(a.yaw)>3,"incorrect intermediate pose");
            check(animation.present(farm,floor,124) && !animation.active() &&
                  farm.actors.front().x==2.4f && farm.next.front().x==2,"missed endpoint");
            for(auto gap:{0.,-.1,.5}){
                animation.begin(farm,gap,1,true);
                check(!animation.active(),"interpolated a seek or pause");
            }
            animation.begin(farm,.04,5,true);
            check(!animation.active(),"smoothed fast forward");
            animation.begin(farm,.04,1,false);
            check(!animation.active(),"smoothed hidden view");
            farm.actors.front().water.physical=true;
            animation.begin(farm,.04,1,true);
            check(!animation.active(),"mixed physical owner");
        }
        for (int speed : {1, 5}) {
            wild::webgpu::ActorView farm;
            struct Hud {
                std::string spriteName;
                void sprite(const char *id, int, int, int, int, std::uint32_t) { spriteName = id; }
            } hud;
            J view = {{"elapsed", 10.}, {"actors", J::array()}, {"gesture", nullptr}};
            check(farm.build(view, {}, height, false, speed), "empty farm");
            view["gesture"] = {{"kind", "multiply"}, {"at", 10.}, {"origin", nullptr},
                               {"contact", {{"x", 5}, {"y", 1}, {"z", 8}}}};
            view["effects"] = J::array({J::array({"multiply", 5, 8, .65, .25, 15})});
            view["elapsed"] = 10.25;
            check(farm.build(view, {}, height, true, speed) && farm.effects.size() == 2 &&
                  !farm.effects.front().reducedMotion && farm.effects.back().kind == "cast-multiply",
                  "farm gesture at speed");
            farm.spellOverlay.draw(hud, 800, 480, false, 0);
            view["gesture"] = nullptr;
            view["effects"][0][4] = 4;
            view["elapsed"] = 14.;
            view["reducedMotion"] = true;
            check(farm.build(view, {}, height, true, speed) && farm.effects.size() == 1 &&
                  farm.effects.front().reducedMotion && farm.effects.front().age == 4,
                  "active bonus after the summon");
            farm.spellOverlay.draw(hud, 800, 480, false, 6./speed);
            check(hud.spriteName == (speed == 5 ? "juice-multiply" : ""), "overlay used simulation speed");
        }
        // A paused command publishes time zero. Acquire the witness on
        // resume, not on the frozen frame or after a late publication.
        {
            wild::webgpu::ActorView clear;
            wild::CameraObstacles catalog;
            std::vector<WorldItem> items={{"house:mapungubwe",83,.012f,0}};
            const float roof[][3]={{4.155f,2.481f,2.039f}};
            catalog.add(items[0].mesh,roof,1,sizeof roof[0]);
            J state={{"elapsed",1.25},{"hud",{{"raid",true}}},{"actors",J::array()},
                     {"gesture",{{"kind","shield"},{"at",1.},{"origin",nullptr},
                                 {"contact",{{"x",83},{"y",0},{"z",-2}}}}}};
            check(clear.build(state,{},[](float,float){return 0.f;},false,1,false,{&catalog,&items}) &&
                  clear.actors.size()==1 && clear.actors[0].z==-4 && clear.effects.size()==1 &&
                  clear.effects[0].z==-4 && clear.effects[0].toZ==-2,"Web roof summon");
        }
        for (auto kind : {"growth", "multiply"}) {
            wild::webgpu::ActorView running, paused, late;
            J state = {{"elapsed",34.}, {"hud",{{"raid",false}}},
                       {"gesture",{{"kind",kind},{"at",34.},{"origin",nullptr},
                                   {"contact",{{"x",82.5},{"y",8.18},{"z",6}}}}},
                       {"actors",J::array({J::array({"worker-10","youngMale","idle",
                                                  82.97668,4.21247,-.10934,1.95})})}};
            check(running.build(state,{},height) && paused.build(state,{},height,false,1,true) &&
                  paused.build(state,{},height,true,1,true) && late.build(state,{},height,false,1,true),
                  "paused cast setup");
            check(!paused.actors[0].glance && !paused.actors[0].gazeX,"paused cast moved eyes");
            state["elapsed"]=34.04;
            check(running.build(state,{},height,true) && paused.build(state,{},height,true),
                  "resumed cast");
            state["elapsed"]=34.5;
            check(running.build(state,{},height,true) && paused.build(state,{},height,true) &&
                  late.build(state,{},height,true),"cast follow-through");
            const auto &a=running.actors[0], &b=paused.actors[0];
            check(a.glance<-.25f && b.glance==a.glance && b.gazeX==a.gazeX && b.lift==a.lift,
                  "paused command consumed the witness before resume");
            check(!late.actors[0].glance && !late.actors[0].gazeX,"late witness replay");
        }
        {
            wild::webgpu::ActorView restView;
            J view = {{"elapsed", 15.}, {"hud", {{"raid", false}}}, {"gesture", nullptr},
                      {"actors", J::array({J::array({"worker-1", "olderMale", "idle", 1, 2, 0, .4})})},
                      {"rests", {{"worker-1", J::array({.08, -.04})}}}};
            check(restView.build(view, {}, height), "rest publication");
            check(std::abs(restView.actors[0].restTurn - .08f) < 1e-6f &&
                  std::abs(restView.actors[0].restTilt + .04f) < 1e-6f, "published rest pose dropped");
            view["hud"]["raid"] = true;
            view["elapsed"] = 15.05;
            check(restView.build(view, {}, height, true), "raid rest publication");
            check(restView.actors[0].restTurn == 0 && restView.actors[0].restTilt == 0,
                  "rest pose survived raid");
        }
        {
            wild::webgpu::ActorView people;
            J pair = {{"elapsed", 15.9}, {"hud", {{"raid", false}}},
                      {"actors", J::array({J::array({"worker-1", "youngMale", "idle", 1, 2, 0, 0}),
                                           J::array({"worker-2", "olderMale", "idle", 1, 3.5, 3.14, 0})})},
                      {"exchange", {{"from", "worker-1"}, {"to", "worker-2"}, {"at", 15.}, {"affinity", .9}}}};
            check(people.build(pair, {}, height) && people.actors[0].smile > .1f &&
                  people.actors[1].mouth > 0 && people.actors[1].gazeY > 0 &&
                  people.actors[0].gazeY < 0, "missing social reply or eye contact");
            check(people.build(pair, {}, height, true, 5) && !people.actors[0].smile, "fast reply");
            check(people.build(pair, {}, height, true, 1, true) && !people.actors[0].smile, "paused reply");
            pair["hiring"] = true;
            check(people.build(pair, {}, height) && !people.actors[0].smile, "reply while hiring");
            pair.erase("hiring");
            pair["village"] = J::array({J::array({"bless", 1, 3, 0, .65}), J::array({"repair", 1, 3, 0, .75})});
            check(people.build(pair, {}, height) && people.effects.size() == 2 &&
                  people.effects.back().kind == "village-repair", "village effects dropped");
            pair["elapsed"] = 16.25;
            pair.erase("village");
            check(people.build(pair, {}, height) && people.effects.empty() &&
                  people.actors[0].gazeY < -.2f && !people.actors[1].smile, "repair priority");
            pair["village"] = J::array({J::array({"arrival", nullptr, 3, 0, .65})});
            check(!people.build(pair, {}, height) && people.actors[0].gazeY < -.2f, "invalid cue committed");
            pair.erase("village");
            pair.erase("exchange");
            pair["impactOwners"] = {{"session", "next"}, {"rows", J::array()}};
            check(people.build(pair, {}, height) && !people.actors[0].gazeY, "observer crossed sessions");
            pair["actors"][0][2] = "water";
            pair["village"] = J::array({J::array({"splash", 1, 2, .14, .55})});
            check(people.build(pair, {}, height), "water cue");
            const auto response = people.actors[0].gazeY;
            pair["reducedMotion"] = true;
            check(people.build(pair, {}, height) && response < people.actors[0].gazeY,
                  "splash ignored reduced motion");
        }
        {
            wild::webgpu::ActorView frames;
            J frame = {{"elapsed", 1.}, {"hud", {{"raid", false}}},
                       {"actors", J::array({J::array({"worker-1", "youngMale", "idle", 1, 2, 0, 0})})}};
            auto update = [&](const char *clip, double time, bool drawn = true) -> const WorldActor & {
                frame["actors"][0][2] = clip;
                frame["actors"][0][6] = time;
                frame["elapsed"] = frame["elapsed"].get<double>() + .05;
                check(frames.build(frame, {}, height, drawn), "worker publication");
                return frames.actors.at(0);
            };
            using Step = WorldActor::Step;
            check(update("idle", 0).step.from == Step::none, "invented worker history");
            check(update("walk", .075).step.from == Step::rest, "missing walk start");
            check(update("run", .05, false).step.from == Step::none, "unseen walk used");
            frame["reducedMotion"] = true;
            check(update("walk", .15).step.from == Step::none, "reduced motion ignored");
            frame["reducedMotion"] = false;
            frame["hud"]["raid"] = true;
            check(update("idle", 0).step.from == Step::none, "raid transition");
            frame["hud"]["raid"] = false;
            update("harvest", .1);
            check(update("harvest", .37).load.pickup, "missed crate cadence");
            check(update("plant", 3.64, false).load.field, "missed late planting on first frame");
            check(update("water", .72).gazeY < 0, "eyes did not follow watering");
            check(update("idle", 0).step.from == Step::none, "early watering exit kept hand grip");
            update("water", 3.36);
            check(update("idle", .1).step.from == Step::water, "missing watering exit");
            check(update("walk", .075).step.from == Step::water, "idle interrupted hand release");
            update("water", 3.36);
            check(update("walk", .075, false).step.from == Step::none, "unseen water handoff");
            check(update("harvest", .1).step.from == Step::walk, "missing harvest entry");
            update("harvest", 3.56);
            check(update("walk", .075).step.from == Step::harvest, "missing harvest exit");
            update("water", 3.36);
            frame["hiring"] = true;
            check(update("walk", .075).step.from == Step::none, "hiring kept water grip");
            check(!update("plant", 3.64).load.field, "hiring kept planting reach");
            update("harvest", .37);
            check(!update("harvest", .64).load.pickup, "hiring kept pickup");
            frame["hiring"] = false;
            frame["emotions"] = {{"worker-1", {0, 255, 0, 0}}};
            const auto seed = wild::acting::faceTraits("worker-1");
            const double cycle = 3.2 + 2.1 * (seed & 255) / 255.;
            frame["actors"][0][2] = "idle";
            frame["elapsed"] = cycle * (2. - (seed >> 8) / 16777216.) + .16;
            check(frames.build(frame, {}, height), "fatigued worker");
            const auto face = frames.actors[0];
            check(face.blink > wild::acting::blinkAt(seed, frames.elapsed) && face.blink <= 1, "fatigue blink");
            frame["actors"][0][2] = "walk";
            frame["actors"][0][6] = .11;
            check(frames.build(frame, {}, height) && frames.actors[0].mouth == face.mouth, "reset breath on walk");
            frame["emotions"]["worker-1"][2] = 256;
            check(!frames.build(frame, {}, height) && frames.actors[0].mouth == face.mouth, "invalid mood published");
            frame.erase("emotions");
            check(!update("fall", .12).blink, "spontaneous blink during fall");
            frame["hud"]["raid"] = true;
            check(update("run", .6).smile < 0 && frames.actors[0].mouth > 0, "missing alarm");
        }
        J state = {
            {"elapsed", 10.},
            {"actors", J::array({J::array({"worker-1", "youngMale", "idle", 1, 2, 0, 0}),
                                 J::array({"animal-2", "lion", "run", 3, 4, .7, 1}),
                                 J{{"id", "animal-3"},
                                   {"species", "warthog"},
                                   {"status", "walking"},
                                   {"x", 6},
                                   {"z", 7},
                                   {"heading", .2}}})},
            {"impactOwners",
             {{"rows", J::array({J{{"id", "animal-2"},
                                   {"species", "lion"},
                                   {"phase", "falling"},
                                   {"since", 9.},
                                   {"palette", false},
                                   {"joints", 1}}})},
              {"exits",
               J::array({J{{"id", "animal-3"}, {"species", "warthog"}, {"at", 9.8}, {"bones", 1}}})}}}};
        std::vector<uint8_t> bytes;
        f64(bytes, 99);
        f64(bytes, 7);
        f64(bytes, 88);
        for (int i = 0; i < 16; i++)
            f32(bytes, float(i));
        for (int t = 0; t < 3; t++)
            for (int k = 0; k < 10; k++)
                f64(bytes, k == 6 || k >= 7 ? 1. : 0.);
        J cast = state;
        cast["gesture"] = {{"at", 9.75},
                           {"kind", "attack"},
                           {"origin", nullptr},
                           {"contact", {{"x", 5}, {"y", 1}, {"z", 8}}}};
        check(v.build(cast, bytes, height) && v.actors.size() == 4 && v.actors.back().model == "guardian" &&
                  v.effects.back().kind == "cast-attack",
              "gesture missing");
        auto impact = cast;
        impact["effects"] = J::array({J::array({"attack", 5, 8, 1.35, .01, .75})});
        impact["crates"] = J::array({J{{"id", "crate-1"}, {"x", 4}, {"z", 8}}});
        for (int speed : {1, 5}) {
            check(v.build(impact, bytes, height, true, speed, true) && v.actors.size() == 5 &&
                      v.actors[3].castActing == (speed < 5) && v.actors[4].clip == "ground-crate" &&
                      v.effects.size() == 2 && v.effects[0].kind == "attack" && v.effects[1].kind == "cast-attack",
                  "paused impact and loose cargo order");
        }
        impact["reducedMotion"] = true;
        check(v.build(impact, bytes, height) && !v.actors[3].castActing && v.effects.size() == 2,
              "reduced motion changed impact");
        check(v.build(cast, bytes, height) && v.effects.size() == 1, "stale impact");
        auto invalid = cast;
        invalid["gesture"]["contact"]["x"] = "bad";
        check(!v.build(invalid, bytes, height) && v.actors.size() == 4 &&
                  v.effects.back().kind == "cast-attack",
              "partial gesture publication");
        invalid = cast;
        invalid["actors"][0][0] = "summoned-guardian";
        check(!v.build(invalid, bytes, height), "duplicate summon");
        invalid.erase("gesture");
        check(!v.build(invalid, bytes, height), "ordinary actor occupied guardian identity");
        invalid = state;
        invalid["actors"][0][1] = "guardian";
        check(!v.build(invalid, bytes, height), "ordinary row used guardian model");
        invalid = state;
        invalid["impactOwners"]["rows"][0]["species"] = "guardian";
        check(!v.build(invalid, bytes, height), "physical guardian accepted");
        cast["gesture"]["at"] = 7.;
        check(v.build(cast, bytes, height) && v.actors.size() == 3 && v.effects.empty(), "stale guardian");
        check(v.build(state, bytes, height), "mixed frame rejected");
        check(v.actors.size() == 3 && v.exits.size() == 1 && v.exits[0].id == "animal-3", "mixed rows/exits");
        const auto &animal = find(v, "animal-2");
        check(animal.x == 3 && animal.z == 4 && animal.y == 7 && animal.yaw == 0 &&
                  animal.bones.size() == 16 && animal.bones[15] == 15,
              "physical pose projection");
        check(find(v, "animal-3").sampleId == 3 && find(v, "worker-1").y == height(1, 2) + .025f,
              "logical projection");
        const auto prior = v.actors.size();
        auto badBytes = bytes;
        badBytes.pop_back();
        check(!v.build(state, badBytes, height) && v.actors.size() == prior && v.exits.size() == 1,
              "truncated frame atomicity");
        J bad = state;
        bad["actors"].push_back(bad["actors"][0]);
        check(!v.build(bad, bytes, height) && v.actors.size() == prior, "duplicate actor accepted");
        bad = state;
        bad["impactOwners"]["rows"].push_back(bad["impactOwners"]["rows"][0]);
        check(!v.build(bad, bytes, height) && v.actors.size() == prior, "duplicate owner accepted");
        bad = state;
        bad["actors"][1][0] = "animal-02";
        bad["impactOwners"]["rows"][0]["id"] = "animal-02";
        check(!v.build(bad, bytes, height) && v.actors.size() == prior, "noncanonical owner accepted");
        bad = state;
        bad["impactOwners"]["rows"][0]["since"] = 11.;
        check(!v.build(bad, bytes, height) && v.actors.size() == prior, "future owner accepted");
        J omitted = state;
        omitted["impactOwners"]["rows"][0]["joints"] = 0;
        omitted["impactOwners"].erase("exits");
        check(v.build(omitted, {}, height), "omitted pose rejected");
        check(v.actors.size() == 2 && v.exits.empty(), "omitted owner reused or stale exit");
        J ordinary = {{"elapsed", 11.},
                      {"actors", J::array({J::array({"animal-2", "lion", "run", 3, 4, .7, 1})})},
                      {"impactOwners", {{"rows", J::array()}}}};
        check(v.build(ordinary, {}, height) && v.actors.size() == 1 && v.actors[0].bones.empty() &&
                  v.actors[0].yaw == .7f && v.exits.empty(),
              "ordinary next frame reused old pose");
        bad = ordinary;
        bad["impactOwners"]["exits"] = state["impactOwners"]["exits"];
        check(!v.build(bad, bytes, height) && v.actors.size() == 1, "invalid exit accepted");
        if (argc == 2) {
            std::ifstream file(argv[1], std::ios::binary);
            check(bool(file), "real frame file");
            std::vector<uint8_t> frame((std::istreambuf_iterator<char>(file)), {});
            check(frame.size() >= 12 && std::memcmp(frame.data(), "WGP1", 4) == 0, "frame header");
            auto u = [&](int n) {
                return std::uint32_t(frame[n]) | (std::uint32_t(frame[n + 1]) << 8) |
                       (std::uint32_t(frame[n + 2]) << 16) | (std::uint32_t(frame[n + 3]) << 24);
            };
            const auto j = u(4), b = u(8);
            check(j && std::size_t(j) + b + 12 == frame.size(), "frame lengths");
            auto real = J::parse(frame.begin() + 12, frame.begin() + 12 + j);
            std::vector<uint8_t> payload(frame.begin() + 12 + j, frame.end());
            check(v.build(real, payload, height), "real WGP1 frame rejected");
            bool physical = false;
            for (const auto &a : v.actors)
                if (!a.bones.empty())
                    physical = true;
            check(physical, "real frame lacks pose");
            std::cout << "PASS captured real WGP1 physical publication actors=" << v.actors.size() << '\n';
        }
        std::cout << "PASS current-frame mixed poses, exits, omission and malformed publications\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
