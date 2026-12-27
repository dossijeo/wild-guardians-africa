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
        auto repairView = snapshot(1);
        repairView["defense"]["canRepair"] = true;
        repairView["defense"]["repairs"] = J::array({J::array({"wall-1", 4, 5, 1.5, true})});
        check(pub.publish(1, 1, repairView.dump()), "publish first");
        auto first = pub.read(1);
        check(world.projectPublished(game, frame, controls, pub, first, 1), "project first");
        check(hud.canRepair && hud.repairs.size() == 1 && hud.repairs[0].id == "wall-1" &&
                  hud.repairs[0].x == 4 && hud.repairs[0].z == 5 && hud.repairs[0].y == 2 &&
                  hud.repairs[0].radius == 1.5f && hud.repairs[0].eligible,
              "repair projection");
        world.interpolatePublished(frame, 1);
        check(game.day == 1 && game.money == 101 && world.actors().size() == 1 && world.actors()[0].x == 1,
              "first visual");
        check(pub.publish(1, 2, snapshot(2).dump()) && pub.publish(1, 3, snapshot(3).dump()),
              "publish skipped");
        auto latest = pub.read(1);
        check(world.projectPublished(game, frame, controls, pub, latest, 1), "project latest");
        check(!hud.canRepair && hud.repairs.empty(), "old view clears repair permission and targets");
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
        check(pub.publish(1, 4, repairView.dump()) &&
                  world.projectPublished(game, frame, controls, pub, pub.read(1), 1) && hud.canRepair,
              "restore repair view");
        auto partial = snapshot(5);
        partial["defense"]["canRepair"] = true;
        check(pub.publish(1, 5, partial.dump()) &&
                  world.projectPublished(game, frame, controls, pub, pub.read(1), 1) &&
                  !hud.canRepair && hud.repairs.empty(), "partial repair view clears previous state");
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
        auto grow = snapshot(1);
        grow["gesture"] = {{"kind","growth"},{"at",1.0},{"origin",nullptr},{"contact",{{"x",2},{"z",3},{"y",2}}}};
        grow["actors"] = J::array({J::array({"worker-1","youngFemale","idle",2,4,0,.3,0}),
                                  J::array({"worker-2","olderMale","idle",6,4,0,.2,0}),
                                  J::array({"worker-3","youngMale","carry",2,3,0,.2,0})});
        unsigned seq=1;
        auto sample=[&](double at){
            grow["elapsed"]=at;
            check(pub.publish(2,++seq,grow.dump())&&world.projectPublished(game,frame,controls,pub,pub.read(2),2),"Grow projection");
            world.interpolatePublished(frame,1);
        };
        sample(1);sample(1.5);
        check(world.actors()[0].lift>0 && world.actors()[1].lift==0 && world.actors()[2].lift==0,"Only nearby idle worker should notice Grow");
        grow["actors"][0][2]="water";
        sample(1.6);
        check(world.actors()[0].lift==0 && world.actors()[1].lift==0,"Water must take priority");
        grow["gesture"]["at"]=1.7;
        sample(1.7);sample(2.2);
        check(world.actors()[1].lift==0,"Repeated cast must not solicit another glance");
        sample(5);
        check(world.actors().size()==3,"Expired cast must not replay");
        grow["gesture"]["at"] = 6.;
        sample(6); sample(6.5);
        check(world.actors()[1].lift > 0, "Observer cooldown did not release");
        grow["raid"] = true;
        sample(6.6);
        check(world.actors()[1].lift == 0, "Raid must preempt a glance before flight starts");
        grow["actors"][1][2] = "run";
        sample(6.7);
        check(world.actors()[1].clip == "run" && !world.actors()[1].glance, "Flight must retain its pose");
        grow["raid"] = false;
        grow["actors"][1][2] = "idle";
        grow["gesture"]["at"] = 10.;
        sample(10.9);
        check(world.actors().size() == 4 && !world.actors()[1].lift, "Late publication replayed a glance");
        grow["gesture"] = nullptr;
        grow["actors"][0][2] = "idle";
        grow["actors"][1][5] = -1.57;
        grow["village"] = J::array({J::array({"arrival",2,4,0,.65})});
        sample(14);
        grow.erase("village");
        sample(14.4);
        check(!world.actors()[0].lift && world.actors()[1].lift > 0, "Only a neighbour notices arrival");
        grow["emotions"]={{"worker-2",{0,0,220,0}}};
        sample(14.42);
        check(world.actors()[1].smile<-.7f && world.actors()[1].lift>0,
              "Arrival masked concern or lost attention");
        grow.erase("emotions");
        grow["actors"][1][2] = "Dig";
        sample(14.5);
        check(!world.actors()[1].lift && !world.actors()[0].lift, "Repair overrides local attention");
        grow["actors"][1][2] = "idle";
        grow["exchange"] = {{"from","worker-1"},{"to","worker-2"},{"at",18.}};
        hud.paused = false;
        sample(18.15);
        check(world.actors()[0].gazeX > 0 && !world.actors()[0].glance && !world.actors()[1].gazeX,
              "Eyes must acquire the neighbour before the head turns");
        check(world.actors()[0].gazeY<0 && !world.actors()[1].gazeY,
              "Taller greeter should look down before the listener responds");
        sample(18.3);
        check(world.actors()[0].glance != 0 && !world.actors()[0].torsoTurn, "Head must lead shoulders");
        sample(18.4);
        check(world.actors()[0].lift > 0 && !world.actors()[1].lift, "Neighbour replied too soon");
        grow["exchange"]["affinity"] = .9;
        sample(18.9);
        check(world.actors()[0].blink==0 && world.actors()[1].mouth>0,
              "Recognition should not blink just before worker-1's spontaneous blink");
        const auto &listener = world.actors()[1];
        check(listener.lift<0 && listener.lift+listener.gazeY/3.2f>0,
              "Recognition nod dropped the shorter listener's gaze below level");
        grow["emotions"]={{"worker-1",{0,0,220,0}},{"worker-2",{255,0,0,0}}};
        sample(18.92);
        check(world.actors()[0].smile<-.7f && world.actors()[0].mouth>.22f &&
              world.actors()[1].smile>.7f, "Dialogue replaced the published mood");
        grow["emotions"]["worker-2"] = {0,0,220,0};
        sample(18.94);
        check(world.actors()[1].mouth>world.actors()[0].mouth+.025f,
              "Concern masked the second speaker's reply");
        check(!world.actors()[0].restTilt && !world.actors()[1].restTilt,
              "Idle mood pulled the greeting away from eye contact");
        grow.erase("emotions");
        grow["exchange"].erase("affinity");
        sample(19.);
        check(world.actors()[0].smile > 0 && world.actors()[1].mouth > 0, "Missing social expression");
        check(world.actors()[0].torsoTurn > 0 && world.actors()[0].torsoTurn < world.actors()[0].glance,
              "Shoulders must follow without overtaking head");
        check(world.actors()[1].lift < 0, "Missing delayed acknowledgement");
        check(world.actors()[0].gazeY<0 && world.actors()[1].gazeY>0,
              "Listener should look up to meet the taller greeter");
        grow["actors"][0][2] = "carry";
        sample(19.1);
        check(!world.actors()[0].torsoTurn && !world.actors()[1].torsoTilt, "Carry must clear shoulder motion");
        check(!world.actors()[0].lift && !world.actors()[1].lift, "Carry must end both glances");
        grow["actors"][0][2] = "idle";
        grow["rests"] = {{"worker-1",{.09,-.04}}};
        hud.speed = 5;
        sample(19.2);
        check(!world.actors()[0].restTurn && !world.actors()[0].restTilt &&
              !world.actors()[0].lift && !world.actors()[1].lift, "Fast play must skip idle decoration");
        hud.speed = 1;
        sample(19.3);
        check(world.actors()[0].blink>.9f, "Keep the spontaneous blink");
        check(world.actors()[0].restTurn>0 && world.actors()[0].restTurn<.09f,
              "Idle turn must ease back after eye contact");
        sample(20.08);
        check(!world.actors()[0].gazeY && !world.actors()[1].gazeY,
              "Vertical gaze outlived the exchange");
        sample(21.);
        check(world.actors()[0].restTurn > 0 && !world.actors()[0].lift && !world.actors()[1].lift,
              "Rest should resume without replaying a stale exchange");
        grow["actors"][0].push_back("person-42");
        grow["actors"][1].push_back("person-43");
        sample(22.);
        const auto identity = world.actors()[0].faceTraits;
        check(identity && identity != world.actors()[1].faceTraits, "Distinct people need distinct faces");
        grow["actors"][0][0] = "worker-99";
        grow["actors"][0][2] = "carry";
        sample(23.);
        check(world.actors()[0].faceTraits == identity, "A new contract changed facial identity");
        grow.erase("rests");
        grow["actors"][0][2] = "idle";
        grow["actors"][0].push_back(0);
        grow["actors"][1].push_back(0xffffff);
        grow["exchange"] = {{"from","worker-99"},{"to","worker-2"},{"at",24.}};
        sample(24.55);
        check(world.actors()[1].lift < 0, "Outgoing listener missed early response");
        sample(25.);
        const float outgoing = world.actors()[1].smile;
        grow["actors"][1][9] = 0;
        grow["exchange"]["at"] = 27.;
        sample(27.55);
        check(!world.actors()[1].lift, "Reserved listener should hesitate");
        sample(28.);
        check(world.actors()[1].smile > 0 && world.actors()[1].smile < outgoing,
              "Reserved response should be subtler");
        const auto stranger = world.actors()[1];
        grow["exchange"] = {{"from","worker-99"},{"to","worker-2"},{"at",30.},{"affinity",1.}};
        sample(31.);
        const auto &friendPose = world.actors()[1];
        check(friendPose.smile > stranger.smile && friendPose.lift < stranger.lift &&
              friendPose.x == stranger.x && friendPose.z == stranger.z, "Missing recognition nod");
        grow["raid"] = true;
        sample(31.1);
        check(!world.actors()[1].lift && !world.actors()[1].smile, "Recognition survived a raid");
        grow.erase("exchange");
        grow["emotions"] = {{"worker-2",{0,0,210,0}}};
        sample(32.);
        check(world.actors()[1].smile < -.5f && !world.actors()[1].glance, "Concern interrupted raid posture");
        grow["raid"] = false;
        grow["emotions"]["worker-2"] = {0,0,0,240};
        sample(33.);
        check(world.actors()[1].smile > 0 && world.actors()[1].restTilt > 0, "Missing relief");
        grow["emotions"]["worker-2"] = {0,220,0,0};
        sample(34.);
        check(world.actors()[1].restTilt < 0 && world.actors()[1].torsoTilt < 0, "Missing tired posture");
        grow["actors"][1][2] = "carry";
        grow["emotions"]["worker-2"] = {255,40,0,0};
        sample(35.);
        check(world.actors()[1].smile > 0 && !world.actors()[1].torsoTilt, "Joy changed crate pose");
        grow["actors"][1][2] = "getup";
        sample(35.1);
        check(!world.actors()[1].mouth && !world.actors()[1].smile, "Recovery must override emotion");
        // Cue ownership is read from accepted rows, never from an input command.
        grow.erase("emotions");
        grow["actors"][0][2]="water";
        grow["village"]=J::array({J::array({"splash",2,4,.17,.55})});
        sample(36.);
        check(world.actors()[0].gazeY<0 && !world.actors()[1].gazeY && !world.actors()[2].gazeY,
              "Water contact escaped its working neighbour");
        hud.speed=5;
        sample(36.1);
        check(!world.actors()[0].gazeY,"Fast play retained a contact");
        hud.speed=1;
        grow["actors"][0][2]="harvest";
        grow["village"]=J::array({J::array({"leaf",2,4,.31,.55})});
        sample(36.2);
        const float firstPick=world.actors()[0].smile;
        check(firstPick>.10f,"Harvest effort masked the pick");
        grow["emotions"]={{"worker-99",{0,0,220,0}}};
        sample(36.3);
        check(world.actors()[0].smile<-.5f,"Harvest erased concern");
        grow.erase("emotions");
        grow.erase("village");
        grow["actors"][0][2]="water";
        grow["gesture"]={{"kind","shield"},{"at",36.1},{"origin",nullptr},
                         {"contact",{{"x",2},{"z",3},{"y",2}}}};
        grow["raid"]=true;
        sample(36.5);
        check(world.actors().back().castActing && world.actors().back().clip=="Spell_Shield",
              "Published shield did not own its expression");
        Preferences prefs;
        prefs.reduced=true;
        controls.open(frame,game,prefs);
        sample(36.55);
        check(!world.actors().back().castActing,"Reduced motion retained the expression");
#ifdef WILD_NATIVE_ANIMALS
        prefs.reduced=false;
        controls.open(frame,game,prefs);
        grow["gesture"]=nullptr;
        grow["nativeAnimals"]=1;
        grow["actors"]=J::array({J{{"id","animal-8"},{"species","hyena"},{"status","waiting"},
                                         {"x",2.0},{"z",4.0},{"heading",0.0}}});
        world.enableNativeAnimals(true);
        sample(37.);
        check(world.actors().at(0).stance==WorldActor::Stance::pause,"Missing stop reaction");
        grow["actors"][0]["status"]="retreating";
        sample(37.1);
        check(world.actors().at(0).stance==WorldActor::Stance::leave,"Missing departure reaction");
        grow["actors"][0]["status"]="attacking";
        grow["actors"][0]["animation"]="Charged_Upward_Slash";
        grow["actors"][0]["attackRemaining"]=.5;
        grow["actors"][0]["attackId"]="attack-21";
        sample(37.2);
        check(world.actors().at(0).stance==WorldActor::Stance::none,"Attacking with a reaction");
#endif
        // A 50 ms interval straddles the gait boundary. The root and feet
        // must stay at the same interpolation fraction on both sides.
        grow["actors"] = J::array({J::array({"worker-1","youngFemale","walk",2,4,0,2.83,0})});
        grow["gesture"] = nullptr;
        hud.speed = 1;
        hud.paused = false;
        sample(38.);
        auto partialStep = [&](double at, double phase, float dt) {
            grow["elapsed"] = at;
            grow["actors"][0][6] = phase;
            check(pub.publish(2,++seq,grow.dump()) &&
                  world.projectPublished(game,frame,controls,pub,pub.read(2),2), "Step publication");
            world.interpolatePublished(frame,dt);
            return world.actors()[0].time;
        };
        grow["actors"][0][3] = 2.1;
        check(std::abs(partialStep(38.05,.03,.025f)-2.8675f)<.00001f &&
              std::abs(world.actors()[0].x-2.05f)<.00001f, "Walk wrap outran the root");
        check(std::abs(partialStep(38.10,.105,.025f)-.04875f)<.00001f,
              "Early publication lost the unfinished step");
        world.interpolatePublished(frame,1);
        check(world.actors()[0].time==.105f, "Gait failed to reach published phase");
        check(partialStep(38.15,.02,0)==.02f, "Backward seek became a full step");
        grow["actors"][0][2]="harvest";
        partialStep(38.20,3.59,1);
        check(partialStep(38.25,.01,0)==.01f, "Work marker interpolated as a gait");
        prefs.reduced=false;
        controls.open(frame,game,prefs);
        grow["raid"]=false;
        hud.speed=1;
        hud.paused=false;
        auto& row=grow["actors"][0];
        row[2]="harvest";
        partialStep(39.,0,1);
        partialStep(39.05,.075,1);
        check(!world.actors()[0].load.pickup,"Ordinary harvest changed");
        partialStep(39.1,0,1);
        partialStep(39.15,.27,1);
        check(world.actors()[0].load.pickup,"Missed crate cadence");
        for(int i=2;i<=13;++i)partialStep(39.1+.05*i,.27*i,1);
        check(world.actors()[0].load.pickup,"Lost pickup");
        row[2]="carry";
        partialStep(39.8,1.3,0);
        check(world.actors()[0].load.planted==1&&world.actors()[0].load.rise==0,"Pickup did not meet the crate");
        world.interpolatePublished(frame,1);
        for(int i=1;i<=5;++i)partialStep(39.8+.05*i,1.3,1);
        check(world.actors()[0].load.planted==1 && world.actors()[0].load.rise==1,"Gate held an airborne foot");
        for(int i=1;i<=5;++i){
            row[3]=2.1+.08*i;
            partialStep(40.05+.05*i,1.3+.075*i,1);
        }
        check(!world.actors()[0].load.planted,"Walk failed to resume");
        row[2]="idle";
        partialStep(40.35,0,1);
        check(world.actors()[0].load.release>0,"Release missing");
        row[2]="getup";
        partialStep(40.40,.1,1);
        check(!world.actors()[0].load.release,"Recovery inherited box");
        row[2]="carry";
        partialStep(40.45,.1,1);
        partialStep(40.50,.1,1);
        check(world.actors()[0].load.planted>0,"Stationary hold missing");
        prefs.reduced=true;
        controls.open(frame,game,prefs);
        partialStep(40.55,.1,.01f);
        check(!world.actors()[0].load.planted,"Reduced motion retained a transition");
        prefs.reduced=false;
        controls.open(frame,game,prefs);
        using Step = WorldActor::Step;
        const auto step = [&]{ return world.actors()[0].step; };
        row[2]="water";partialStep(40.61,3.36,1);
        row[2]="walk";partialStep(40.66,1.7,0);
        check(step().from==Step::water && step().age==0 && step().phase==3.36f,"Lost pour exit");
        world.interpolatePublished(frame,.025f);
        check(std::abs(step().age-.025f)<1.e-5f,"Pour exit ran ahead");
        row[2]="harvest";partialStep(40.71,3.55,1);
        row[2]="idle";partialStep(40.76,.2,0);
        check(step().from==Step::harvest && step().age==0,"Missed completed harvest");
        row[2]="water";partialStep(40.81,1.3,1);
        row[2]="walk";partialStep(40.86,.27,1);
        check(step().from==Step::none,"Cancelled pour kept the tool pose");
        row[2]="water";partialStep(40.89,3.39,1);
        row[2]="idle";partialStep(40.92,.1,1);
        check(step().from==Step::water,"Lost release at rest");
        row[2]="walk";partialStep(40.95,.25,0);
        check(step().from==Step::water && std::abs(step().age-.0237f)<1.e-5f,"Restarted pour on departure");
        world.interpolatePublished(frame,1);
        row[2]="idle";
        partialStep(41.,1.,1);
        row[2]="walk";
        partialStep(41.05,2.85,0);
        check(step().from==Step::rest && step().age==0,"Start missed last displayed rest");
        world.interpolatePublished(frame,.025f);
        check(std::abs(step().age-.025f)<1e-5f,"Start lost partial publication");
        partialStep(41.10,.05,1);
        check(std::abs(step().age-.10f)<1e-5f,"Step lost unfinished time");
        partialStep(41.10,.05,1);
        check(std::abs(step().age-.10f)<1e-5f,"Duplicate advanced step");
        partialStep(41.20,.20,1);
        partialStep(41.25,.275,1);
        check(step().from==Step::none,"Step did not finish");
        row[2]="alert";
        partialStep(41.30,.04,0);
        check(step().from==Step::walk && step().age==0,"Alert snapped");
        world.interpolatePublished(frame,1);
        row[2]="getup";
        partialStep(41.35,.1,1);
        check(step().from==Step::none,"Recovery inherited a transition");
        row[2]="carry";
        partialStep(41.60,.4,1);
        row[2]="idle";
        partialStep(41.65,0,1);
        row[2]="run";
        partialStep(41.70,.03,0);
        check(step().from==Step::box && step().age>.012f,"Short gate lost hand release");
        world.interpolatePublished(frame,1);
        prefs.reduced=true;
        controls.open(frame,game,prefs);
        row[2]="idle";
        partialStep(41.75,0,.01f);
        check(step().from==Step::none,"Reduced motion kept step");
        row[2]="plant";
        partialStep(42.,1.12,1);
        check(!world.actors()[0].load.field && !world.actors()[0].gazeY,"Reduced work gesture");
        row[2]="walk";partialStep(42.05,.5,1);
        row[2]="harvest";partialStep(42.10,0,1);
        check(step().from==Step::none,"Reduced harvest entry");
        prefs.reduced=false;
        controls.open(frame,game,prefs);
        for (auto model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
            row[1]=model;
            row[2]="plant";
            const auto &p=world.actors();
            const auto now=43.+double(seq);
            for (bool pickup : {false,true}) {
                double clock=now-(pickup?.5:1.);
                double rate=(row[1]=="youngFemale" || row[1]=="youngMale"?1.5:1.)*(pickup?3.6:1.);
                row[2]="walk";partialStep(clock,2.85,1);
                row[2]="harvest";partialStep(clock+.05,0,0);
                check(step().from==Step::walk && step().age==0,"Lost last stride");
                world.interpolatePublished(frame,1);
                partialStep(clock+.10,.05*rate,1);
                check(std::abs(step().age-.10f)<1e-5f && p[0].load.pickup==pickup,"Wrong crop rate");
                partialStep(clock+.10,.05*rate,1);
                check(std::abs(step().age-.10f)<1e-5f,"Repeated harvest advanced");
                partialStep(clock+.20,.15*rate,1);
                partialStep(clock+.25,.20*rate,1);
                partialStep(clock+.30,.25*rate,1);
                check(step().from==Step::none && p[0].load.pickup==pickup,"Harvest handoff persisted");
            }
            row[2]="plant";
            partialStep(now,1.12,1);
            check(p[0].load.field && p[0].gazeY<-.2f && !p[0].mouth,"Seed focus");
            partialStep(now+.05,3.54,1);
            check(p[0].gazeX<-.2f && p[0].time==3.54f,"Can anticipation");
            row[2]="water";
            partialStep(now+.1,.57,1);
            check(p[0].gazeX<-.15f && p[0].gazeY<-.18f && !p[0].mouth,"Lost pour");
            row[2]="Dig";
            partialStep(now+.15,1.40,1);
            const auto wind=p[0].mouth;
            partialStep(now+.20,1.57,1);
            check(p[0].mouth>wind+.06f && p[0].gazeY<-.2f,"Hoe contact");
            for (int strike : {6,20,34,47,61}) {
                partialStep(now+.21+.001*strike,strike/30.,1);
                check(p[0].mouth>wind+.06f && p[0].gazeX>.2f,"Missed pull");
            }
            partialStep(now+.28,2.07,1);
            check(p[0].mouth>.04f && p[0].gazeY<0,"Lost final pull");
            row[2]="harvest";
            partialStep(now+.30,1.58,1);
            check(p[0].mouth>.1f && p[0].smile<-.12f,"Missing harvest pull");
        }
        world.shutdown();
        SDL_Quit();
        std::cout << "PASS: skipped, duplicate and session views without effects\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
