#define SDL_MAIN_HANDLED
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include "live-world.h"
#include "defense-effects.h"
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
        // A fresh run may lead with the other foot, but never changes the
        // published time or carries another actor's choice across a reorder.
        for (auto model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
            using namespace wild::acting;
            VillageScene scene;
            WorldActor walk;
            walk.id="runner"; walk.clip="walk"; walk.time=.32f; walk.faceTraits=3; walk.model=model;
            const VillageScene::Options raid{true,false,false,true,1};
            auto publish=[&](WorldActor p,WorldActor a,VillageScene::Options h) {
                std::vector<WorldEffect> effects;
                auto other=p;other.id="neighbor";
                std::vector<WorldActor> before{other,p},after{a};
                scene.present(J::object(),14.,h,{.04,0,true},before,after,effects,[](float,float){return 0.f;});
                return after.front();
            };
            auto run=walk;run.clip="run";run.time=0;
            auto start=publish(walk,run,raid);
            check(start.step.otherFoot && start.time==0 && start.step.from==Step::none,"Wrong leading foot");
            auto fast=raid;
            fast.speed=5;
            auto next=run;
            next.time=.04f;
            const auto accelerated=publish(start,next,fast);
            check(accelerated.step.otherFoot && accelerated.time==next.time &&
                  !accelerated.blink && !publish(walk,run,fast).step.otherFoot,
                  "Fast forward changed the running foot");
            check(publish(accelerated,run,raid).step.otherFoot,"Returning from fast forward lost support");
            auto quiet=raid;
            quiet.enabled=false;
            check(publish(start,next,quiet).step.otherFoot && !publish(walk,run,quiet).step.otherFoot,
                  "Switching reduced motion changed the running foot");
            next.id="replacement";
            check(!publish(accelerated,next,fast).step.otherFoot,"Fast forward inherited another stride");
            auto paused=raid;paused.paused=true;
            check(publish(start,run,paused).step.otherFoot && !publish(walk,run,paused).step.otherFoot,
                  "Pause changed foot selection");
            auto second=walk;second.time=.92f;
            auto middle=run;middle.time=.4f;
            check(!publish(second,middle,raid).step.otherFoot,"Changed foot at ambiguous contact");
            middle.time=.46f;
            check(publish(second,middle,raid).step.otherFoot,"Missed opposing support");
            auto turn=run;turn.yaw=1.2f;
            check(!publish(walk,turn,raid).step.otherFoot,"Changed foot on reversal");
            auto active=walk;active.step.from=Step::rest;
            check(!publish(active,run,raid).step.otherFoot,"Interrupted an active step");
            auto changed=run;changed.id="other";
            check(!publish(start,changed,raid).step.otherFoot,"Inherited stride");
            auto prior=start;
            for (float time:{.04f,.32f,.64f,.013f}) {
                run.time=time;
                prior=publish(prior,run,raid);
                check(prior.step.otherFoot && prior.time==time,"Lost foot choice at loop");
            }
            check(!publish(prior,walk,raid).step.otherFoot,"Kept stride after run");
        }
        // A confirmed escape drops the attachment but keeps the interrupted pickup pose.
        for (auto model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
            using namespace wild::acting;
            VillageScene scene;
            std::vector<WorldEffect> effects;
            WorldActor workerRow;
            workerRow.id="worker-1"; workerRow.model=model; workerRow.faceTraits=42;
            auto publish=[&](WorldActor previous, WorldActor current, VillageScene::Options options,
                             VillageScene::Interval interval) {
                WorldActor other=previous;
                other.id="worker-2";
                std::vector<WorldActor> before{other,previous}, after{current};
                scene.present(J::object(),14.,options,interval,before,after,effects,[](float,float){return 0.f;});
                return after.front();
            };
            const VillageScene::Options field{false,false,false,true,1}, raid{true,false,false,true,1};
            const VillageScene::Interval tick{.04,0,true};
            const bool young=workerRow.model.find("young")==0;
            auto last=workerRow;
            last.clip="harvest";
            for (int n=1;n<=(young?16:24);++n) {
                auto crop=workerRow;
                crop.clip="harvest";crop.time=.04f*n*(young?5.4f:3.6f);
                last=publish(last,crop,field,tick);
            }
            check(last.load.pickup,"Pickup cadence lost");
            {
                auto source=workerRow;
                source.clip="idle";source.time=1.36f;source.gazeY=-.52f;source.gazeX=.45f;
                auto crop=workerRow;
                crop.clip="harvest";crop.time=0;
                auto entering=publish(source,crop,field,tick);
                interpolateStep(source,entering,1);
                check(entering.step.from==Step::rest && entering.step.phase==source.time &&
                      entering.gazeY==source.gazeY && entering.gazeX==source.gazeX,
                      "Harvest lost the waiting worker's gaze");
                auto next=crop;next.time=.04f*(young?5.4f:3.6f);
                const auto early=publish(entering,next,field,{.04,.04f,true});
                check(early.step.from==Step::rest && early.step.age==.08f && early.load.pickup,
                      "Lost accelerated pickup on early publication");
                auto halfway=early;
                halfway.time*=.5f;
                interpolateStep(entering,halfway,.5f);
                check(halfway.time==0,"Pickup outran the handoff");
                auto displaced=crop;displaced.x+=.1f;
                check(publish(source,displaced,field,tick).step.from==Step::none,"Harvest hid a moving root");
                source.load.release=.42f;
                check(publish(source,crop,field,tick).step.from==Step::none,"Harvest took a release");
                source.load.release=0;source.recoveryExit=.2f;
                check(publish(source,crop,field,tick).step.from==Step::none,"Harvest took a recovery");
                source.recoveryExit=0;crop.time=.32f;
                check(publish(source,crop,field,tick).step.from==Step::none,"Late harvest restarted");
            }
            auto box=workerRow;box.clip="carry";box.time=.35f;
            {
                auto crop=workerRow;
                crop.clip="harvest";crop.time=3.375f;crop.load.field=true;
                const VillageScene::Interval skipped{young?.15:.225,0,true};
                auto still=box;still.time=0;
                const auto grip=publish(crop,still,field,skipped);
                check(grip.load.carry && grip.load.planted==1 && grip.load.rise==1 &&
                      grip.time==0,"Skipped crop grabbed a walking crate");
                auto firstStep=still;firstStep.x=.0432f;firstStep.time=.06f;firstStep.yaw=2.7f;
                const auto moving=publish(grip,firstStep,field,tick);
                check(moving.step.from==Step::box && std::abs(moving.yaw-.72f)<.00001f,
                      "Skipped crop lost launch or pivot");
                check(!publish(crop,still,field,tick).load.carry &&
                      !publish(crop,firstStep,field,skipped).load.carry,"Ambiguous crop took the hold");
                crop.time=3.35f;
                check(!publish(crop,still,field,skipped).load.carry,"Early hands took a crate");
                crop.time=3.525f;
                auto start=box;
                start.x=.0432f;start.time=.06f;start.yaw=2.7f;
                const auto turn=publish(crop,start,field,tick);
                check(std::abs(turn.yaw-.72f)<.00001f,"Missing pivot out of crop");
                const auto hold=publish(turn,start,field,{0,0,true});
                check(hold.yaw==turn.yaw,"Repeat completed the pivot");
                auto partial=turn;
                partial.yaw*=.5f;
                partial.x*=.5f;
                interpolateLoad(crop,partial,.5f,.04f);
                start.x*=2;start.time*=2;
                const auto next=publish(partial,start,field,{.04,.02f,true});
                check(std::abs(next.yaw-1.44f)<.00001f,"Early publication reset the pivot");
                auto interrupted=start;
                interrupted.x=turn.x;interrupted.time=turn.time;
                const auto block=publish(turn,interrupted,field,tick);
                check(std::abs(block.yaw-1.44f)<.00001f,"Blocked pivot snapped");
                const auto block2=publish(block,interrupted,field,tick);
                check(std::abs(block2.yaw-2.16f)<.00001f,"Blocked pivot lost remaining time");
                const auto done=publish(block2,interrupted,field,tick);
                check(done.yaw==interrupted.yaw && done.load.lastPhase==0,"Blocked pivot did not finish");
                auto stopped=box;
                stopped.time=0;
                const auto first=publish(crop,stopped,field,tick);
                const auto queued=publish(first,stopped,field,tick);
                check(publish(queued,start,field,tick).yaw==start.yaw,"Gate started a crop pivot");
                check(publish(last,start,field,tick).yaw==start.yaw,"Ground pickup started a pivot");
                auto off=field;off.enabled=false;
                check(publish(crop,start,off,tick).yaw==start.yaw,"Reduced motion started a pivot");
                auto escapeRow=start;escapeRow.clip="run";
                check(publish(turn,escapeRow,raid,tick).yaw==escapeRow.yaw,"Raid inherited pivot");
                auto idle=workerRow;idle.clip="idle";idle.yaw=2.7f;
                check(publish(turn,idle,field,tick).yaw==idle.yaw,"Delivery inherited crop pivot");
                start.yaw=-2.7f;
                check(std::abs(publish(crop,start,field,tick).yaw+.72f)<.00001f,"Mirrored pivot");
                start.yaw=.3f;
                check(publish(crop,start,field,tick).yaw==start.yaw,"Ordinary heading lagged");
            }
            const auto lift=publish(last,box,field,tick);
            check(lift.load.carry && lift.load.rise<1,"Missing lift before raid");
            auto run=workerRow;run.clip="run";run.time=.04f;run.z=.096f;
            auto prior=lift;prior.gazeX=.52f;prior.smile=.3f;
            const auto escape=publish(prior,run,raid,tick);
            check(escape.step.pickupDash && !escape.load.carry && escape.clip=="run" &&
                  escape.z==run.z && escape.time==run.time && escape.smile<0,"Raid lost moving pickup");
            auto shown=escape;
            interpolateStep(prior,shown,.5f);
            interruptWork(prior,shown,.5f);
            check(std::abs(shown.gazeX-.13f)<.00001f && shown.smile<0 &&
                  std::abs(shown.step.age-.02f)<.00001f,"Escape changed alarm expression");
            auto paused=raid;paused.paused=true;
            const auto freeze=publish(escape,run,paused,{0,0,true});
            check(freeze.step.pickupDash && freeze.step.age==escape.step.age,"Pause dropped pickup");
            auto forward=freeze;
            for (int n=2;n<=9;++n) {
                auto next=run;next.z*=n;next.time*=n;
                forward=publish(forward,next,raid,tick);
                check(forward.step.pickupDash==(n<=8),"Incorrect escape duration");
            }
            auto still=run;still.z=0;
            // The alarm can publish Run before the route has been reserved.
            // No root advance is required until the next publication.
            auto steady=lift;
            steady.load.rise=1;
            for (float planted : {0.f,1.f}) {
                steady.load.planted=planted;
                for (auto dest : {still,run}) {
                    const auto alarm=publish(steady,dest,raid,tick);
                    check(alarm.step.pickupDash && !alarm.load.carry && alarm.load.rise==1 &&
                          alarm.step.phase==steady.time && alarm.step.planted==planted &&
                          alarm.step.age==(dest.z==steady.z ? 0.f : .04f),"Lost loaded stride at alarm");
                }
                auto idle=still;idle.clip="idle";
                const auto stop=publish(steady,idle,raid,tick);
                check(stop.step.pickupDash && !stop.load.carry && stop.load.lastPhase==steady.time &&
                      stop.load.release>0,"Dropped carry without reservation");
                check(!publish(steady,still,paused,{0,0,true}).step.pickupDash &&
                      !publish(steady,still,raid,{.2,0,true}).step.pickupDash,"Late alarm took carry");
            }
            for (double gap : {0., .04}) {
                auto ready=still;
                ready.time=0;
                const auto start=publish(lift,ready,raid,{gap,0,true});
                check(start.step.from==Step::box && start.step.pickupDash && !start.load.carry &&
                      start.step.age==0.f && start.load.rise==lift.load.rise,
                      "Alarm dropped the pose before root motion");
                auto other=start;
                other.id="worker-3";
                std::vector<WorldActor> oldRows{other,lift},newRows{ready};
                scene.present(J::object(),14.,paused,{0,0,true},oldRows,newRows,effects,
                              [](float,float){return 0.f;});
                check(!newRows.front().step.pickupDash, "Paused neighbor started pickup");
                auto same=publish(start,ready,paused,{0,0,true});
                check(same.step.pickupDash && same.step.age==start.step.age &&
                      same.step.target==start.step.target,"Duplicate alarm changed pose");
                auto resumed=publish(same,run,raid,tick);
                check(resumed.step.pickupDash && std::abs(resumed.step.age-.04f)<.00001f &&
                      resumed.step.target==start.step.target && resumed.time==run.time,
                      "Escape restarted at the first displacement");
                auto blocked=workerRow;
                blocked.clip="idle";
                auto stopped=publish(same,blocked,raid,tick);
                // Only the latest publication is guaranteed to reach the view.
                const auto direct=publish(lift,blocked,raid,tick);
                check(direct.step.pickupDash && !direct.load.carry && direct.step.halt==Step::box &&
                      direct.step.haltAge==stopped.step.haltAge && direct.load.lastPhase==lift.time &&
                      direct.load.planted==stopped.load.planted && direct.load.rise==lift.load.rise &&
                      direct.load.release==stopped.load.release,"Skipped alarm lost the interrupted lift");
                check(stopped.smile==same.smile && stopped.smile==direct.smile &&
                      stopped.smile<-.5f && stopped.mouth==0 && direct.mouth==0,
                      "Blocked escape erased concern or opened a mouth stream");
                auto face=same;
                face.gazeX=.37f;face.gazeY=-.28f;face.blink=.70f;
                auto edgeFace=stopped;
                interpolateLoad(face,edgeFace,1,.04f);
                check(edgeFace.gazeX==face.gazeX && edgeFace.gazeY==face.gazeY && edgeFace.mouth==0,
                      "Blocked escape dropped the gaze or replayed breathing");
                auto tired=stopped;
                tired.blink=.20f;tired.mouth=.12f;
                interpolateLoad(face,tired,.5f,.04f);
                check(std::abs(tired.blink-.45f)<.00001f &&
                      std::abs(tired.mouth-(face.mouth+.12f)*.5f)<.00001f &&
                      std::abs(tired.gazeY+.14f)<.00001f,"Blocked expression skipped the midpoint");
                const auto repeat=publish(stopped,blocked,paused,{0,0,true});
                check(repeat.smile==stopped.smile && repeat.load.release==stopped.load.release,
                      "Pause consumed the blocked expression");
                const auto retry=publish(direct,run,raid,tick);
                check(retry.step.pickupDash && retry.load.release==direct.load.release &&
                      retry.step.haltAge==direct.step.haltAge && !retry.load.carry,"Retry replayed the crate");
                auto away=blocked;away.x=.1f;
                check(!publish(lift,away,raid,tick).step.pickupDash &&
                      !publish(lift,blocked,raid,{.15,0,true}).step.pickupDash &&
                      !publish(lift,blocked,paused,{0,0,true}).step.pickupDash,
                      "Ambiguous raid assumed a blocked pickup");
                check(stopped.step.halt==Step::box && stopped.load.release>0 &&
                      stopped.load.lastPhase==lift.time && stopped.load.rise==lift.load.rise &&
                      !stopped.load.carry, "Blocked escape lost the pose");
                for (int waitMs : {40,120,240,320,349}) {
                    auto waiting=stopped;
                    for (int t=40;t<waitMs;t+=40) {
                        auto idle=blocked;
                        idle.time=.001f*std::min(t+40,waitMs);
                        waiting=publish(waiting,idle,raid,{.001*std::min(40,waitMs-t),0,true});
                    }
                    const auto again=publish(waiting,run,raid,tick);
                    check(again.step.pickupDash && !again.load.carry && again.time==run.time &&
                          again.step.phase==waiting.time && again.load.release==waiting.load.release,
                          "Restart lost interrupted release");
                    auto edge=again;
                    interpolateStep(waiting,edge,1);
                    check(edge.step.age==0 && edge.load.lastPhase==lift.time,
                          "Restart advanced before the first displacement");
                    const auto held=publish(waiting,ready,raid,{0,0,true});
                    const auto back=publish(held,blocked,raid,tick);
                    auto edgeBack=back;
                    interpolateLoad(held,edgeBack,1,.04f);
                    check(std::abs(edgeBack.smile-held.smile)<.00001f,
                          "Second reservation cut the prior expression");
                    check(held.step.age==0 && held.step.pickupDash && back.load.lastPhase==lift.time &&
                          back.load.release>waiting.load.release,"Second hold rewound the lift");
                    check(!publish(waiting,ready,paused,{0,0,true}).step.pickupDash,
                          "Pause started a new launch");
                    auto other=waiting;
                    other.id="replacement";
                    check(!publish(other,run,raid,tick).step.pickupDash,"Another worker inherited the wait");
                }
                for(int n=0;n<9;++n) {
                    const float priorSmile=stopped.smile;
                    stopped=publish(stopped,blocked,raid,tick);
                    check(stopped.smile>=priorSmile && stopped.smile-priorSmile<.15f,
                          "Blocked concern snapped before release");
                }
                check(stopped.smile==0 && stopped.mouth==0,"Idle kept stale alarm expression");
                check(!stopped.step.pickupDash && !stopped.load.carry, "Blocked escape never settled");
                auto edge=resumed;
                interpolateStep(same,edge,1);
                check(std::abs(edge.step.age-same.step.age)<.00001f &&
                      edge.step.phase==same.step.phase && edge.load.rise==same.load.rise,
                      "First escape interval changed the lift");
            }
            check(publish(lift,still,paused,{0,0,true}).step.from==Step::none,
                  "A pause started a new escape");
            for (auto clip:{"walk","water","plant","harvest","Dig","idle"}) {
                auto p=workerRow;p.clip=clip;
                check(publish(p,run,raid,tick).step.from==Step::none &&
                      publish(lift,p,raid,tick).step.from==Step::none,"Raid bridged another task");
            }
            for (int change=0;change<7;change++) {
                auto p=lift;
                if(change==0)p.id="worker-3";
                if(change==1)p.faceTraits++;
                if(change==2)p.model="other";
                if(change==3)p.motionId=5;
                if(change==4)p.sampleId=2;
                if(change==5)p.load.carry=false;
                if(change==6)p.bones.resize(16);
                check(publish(p,run,raid,tick).step.from==Step::none,"Unrelated escape owner");
            }
            for (auto opt:{paused,VillageScene::Options{true,true,false,true,1},
                           VillageScene::Options{true,false,false,false,1},
                           VillageScene::Options{true,false,false,true,5}})
                check(publish(lift,run,opt,tick).step.from==Step::none,"Inactive pickup bridge");
            check(publish(lift,run,raid,{0,0,true}).step.from==Step::none &&
                  publish(lift,run,raid,{.04,0,false}).step.from==Step::none &&
                  publish(lift,run,raid,{.26,0,true}).step.from==Step::none,"Stale pickup bridge");
        }
        // A confirmed pour reuses splash vertices without retargeting the face.
        {
            WorldActor a;
            a.id="w"; a.model="olderFemale"; a.clip="water"; a.faceTraits=7;
            a.load.field=true; a.time=.75f; a.y=.025f;
            WorldEffect e;
            e.kind="village-splash"; e.z=.83f; e.duration=.55f; e.age=.143f;
            std::vector<WorldActor> people{a}, control{a};
            const auto soil=defenseGeometry({e},{});
            wild::acting::contact(control,"splash",0,e.z,e.age);
            wild::acting::contact(people,"splash",0,e.z,e.age,0,nullptr,nullptr,&e);
            const auto pour=defenseGeometry({e},{});
            check(soil.size()==108 && pour.size()==soil.size() && pour[0].y>soil[0].y+.12f &&
                  pour[0].z<.74f && people[0].blink==control[0].blink,"Bad watering path");
            for (float distance : {0.f,1.4f}) {
                e.toX=e.toY=e.toZ=0; e.z=distance;
                wild::acting::contact(people,"splash",0,e.z,e.age,0,nullptr,nullptr,&e);
                check(e.toY==0,"Ambiguous splash acquired a stream");
            }
        }
        // A passer-by already carries another crate closer to the plant.
        // Lock the reaction on the new carrier even across a draw-order change.
        for (bool skipped : {false,true}) for (bool reverse : {false,true}) {
            wild::acting::VillageScene scene;
            std::vector<WorldActor> before(2), after;
            std::vector<WorldEffect> effects;
            for (int n=0;n<2;++n) {
                auto &p=before[n];
                p.id=n?"worker-2":"worker-1";
                p.faceTraits=42+n;
                p.model=n?"olderFemale":"youngMale";
                p.clip=n?"carry":"harvest";
                p.time=n?.7f:(skipped?3.375f:3.54f);
                p.load.field=skipped && !n;
                p.x=n?.38f:.94f;
            }
            const auto start=before;
            for (int tick=0;tick<=4;++tick) {
                after=start;
                after[0].clip="carry";
                after[0].time=.04f*tick;
                after[0].x+=.04f*tick;
                if (reverse != bool(tick%2)) std::swap(after[0],after[1]);
                const J cue={{"village",J::array({J::array({"lift",0,0,tick*.04,.55})})}};
                scene.present(cue,12.+.04*tick,{false,false,false,true,1},{skipped && !tick?.15:.04,0,true},
                              before,after,effects,[](float,float){return 0.f;});
                if (skipped && !tick)
                    check(after[reverse].load.planted==1,"Lift marker lost the planted grip");
                before=after;
            }
            check(after[reverse].gazeY<0 && !after[!reverse].gazeY,
                  "A passing carrier took another worker's lift");
        }
        // A single carrier is closest to both plants. Each harvest
        // still needs its own reaction, independent of publication order.
        for (bool prior : {false,true})
        for (bool reverse : {false,true}) for (bool swap : {false,true}) for (bool constrained : {false,true}) {
            wild::acting::VillageScene scene;
            std::vector<WorldActor> before, after;
            std::vector<WorldEffect> effects;
            for (int tick=-1;tick<=4;++tick) {
                after.clear();
                effects.clear();
                for (int k=0;k<2;++k) {
                    auto &p=after.emplace_back();
                    p.id=k?"worker-2":"worker-1";
                    p.faceTraits=42+k;
                    p.model=k?"olderFemale":"youngMale";
                    p.clip=tick<0?"harvest":"carry";
                    p.time=tick<0?3.56f:.04f*tick;
                    // In the second layout only worker 1 can reach the
                    // right-hand marker, so the first match has to move.
                    p.x=constrained ? (k?-.94f:.86f) : (k?1.8f:.94f);
                    p.z=k&&!constrained ? -.94f : 0.f;
                }
                if (reverse && tick>=0) std::swap(after[0],after[1]);
                J cue=J::object();
                if (tick>=0)
                    cue["village"]=J::array({J::array({"lift",swap?1.8:0.,0,tick*.04,.55}),
                                             J::array({"lift",swap?0.:1.8,0,tick*.04,.55})});
                if (prior) {
                    // A separate harvest completed one publication earlier.
                    // Its age now equals the gap when the other two lift.
                    auto &p=after.emplace_back();
                    p.id="worker-3";
                    p.faceTraits=44;
                    p.model="olderMale";
                    p.clip="carry";
                    p.time=.04f*(tick+1);
                    p.x=5.f;
                    if (tick<0) cue["village"]=J::array();
                    auto &rows=cue["village"];
                    rows.insert(rows.begin(),J::array({"lift",5.,0.,.04*(tick+1),.55}));
                }
                scene.present(cue,12.+.04*tick,{false,false,false,true,1},{.04,0,tick>=0},
                              before,after,effects,[](float,float){return 0.f;});
                before=after;
            }
            check(after[0].gazeY<0 && after[1].gazeY<0 && effects.size()==(prior?3u:2u),
                  "Two harvests gave both lifts to the same worker");
            if (prior)
                check(after[2].gazeY<0,
                      "Matching new lifts displaced the previous owner");
        }
        // Growth on one plot followed by multiplication on another. Only
        // the existing witness may finish looking away during cooldown.
        for (bool task : {false,true}) {
            wild::acting::VillageScene scene;
            std::vector<WorldActor> before, after;
            std::vector<WorldEffect> effects;
            double prior=34.;
            auto publish=[&](int ms,bool second,bool paused=false) {
                after.clear();
                for (int i=0;i<2;++i) {
                    auto &p=after.emplace_back();
                    p.id=i?"worker-12":"worker-10"; p.model=i?"youngFemale":"youngMale";
                    p.clip=task && ms==880 && !i ? "walk" : "idle";
                    p.x=i?81.57308f:82.97668f; p.z=i?4.39896f:4.21247f;
                    p.yaw=i?-.81924f:-.10934f;
                    p.faceTraits=42+i; p.temperament=i?11667070:8744245;
                }
                if (second) std::swap(after[0],after[1]);
                const double now=34.+ms*.001, start=second?34.8:34.;
                const float x=second?88.5f:82.5f, z=second?10.5f:6.f;
                auto &g=after.emplace_back();
                g.id="summoned-guardian"; g.x=x-2; g.z=z+2; g.y=2.25f; g.scale=2.4f; g.time=float(now-start);
                J input={{"gesture",{{"kind",second?"multiply":"growth"},{"at",start},
                                     {"contact",{{"x",x},{"z",z}}}}}};
                scene.present(input,now,{false,false,paused,true,1},{now-prior,0,!before.empty()},
                              before,after,effects,[](float,float){return 0.f;});
                check(after[!second].glance==0 && after[!second].gazeY==0,"Spell recruited another witness");
                prior=now;
                before=after;
                return after[second].glance;
            };
            for (int ms=0;ms<800;ms+=40) publish(ms,false);
            const float turn=publish(800,false);
            check(turn<-.46f && publish(800,true)==turn,"Second spell cut the previous glance");
            const float easing=publish(840,true);
            check(std::abs(easing-.84375f*turn)<.00001f && publish(840,true,true)==easing,
                  "Repeated cast lost the paused gaze");
            check(std::abs(publish(880,true)-(task?0.f:.5f*turn))<.00001f,"Cast overrode work");
            check(std::abs(publish(920,true)-(task?0.f:.15625f*turn))<.00001f,"Cast resumed after work");
            check(!publish(960,true),"Interrupted gaze did not settle");
        }
        // A visible notice yields to a summoned guardian, including when
        // another worker is closer to the spell than the original witness.
        for (auto kind : {"arrival","repair","bless"}) for (bool other : {false,true}) {
            wild::acting::VillageScene scene;
            std::vector<WorldActor> before, after;
            std::vector<WorldEffect> effects;
            const J notice={{"village",J::array({J::array({kind,2,2,0,.65})})}};
            const J cast={{"gesture",{{"kind","growth"},{"at",12.44},{"contact",{{"x",-2},{"z",2}}}}}};
            for (int tick=0;tick<=19;++tick) {
                after.clear();
                effects.clear();
                for(int k=0;k<1+int(other);++k) {
                    auto &p=after.emplace_back();
                    p.id=k?"worker-2":"worker-1";
                    p.faceTraits=42+k;
                    p.model=k?"olderMale":"youngFemale";
                    p.clip="idle";
                    p.x=k?-2.f:0.f;
                }
                if (tick>=11) {
                    if (other && tick%2) std::swap(after[0],after[1]);
                    auto &g=after.emplace_back();
                    g.id="summoned-guardian";
                    g.x=-2; g.y=3; g.z=2; g.scale=4; g.time=.04f*(tick-11);
                }
                scene.present(!tick?notice:tick>=11?cast:J::object(),12.+.04*tick,
                              {false,false,false,true,1},{.04,0,tick>0},before,after,effects,
                              [](float,float){return 0.f;});
                const auto &p=after[other && tick>=11 && tick%2];
                if (tick==10) check(p.glance>.55f,"Missing notice before cast");
                if (tick==11) check(p.glance>.40f && p.glance<.55f,"Cast snapped notice to neutral");
                if (tick==15 && other) check(p.glance==0 && p.gazeX==0,"Old witness held the cast");
                if (tick==19) check(after[!other?0:1-tick%2].gazeY>0,"Cast lost its witness");
                before=after;
            }
        }
        // A welcome during the release should not depend on which
        // publication delivered the arrival notice.
        auto welcome = [](const char *task, int shift, int lag) {
            wild::acting::VillageScene scene;
            std::vector<WorldActor> before, after(1);
            std::vector<WorldEffect> effects;
            const J empty = J::object();
            const J cue = {{"village", J::array({J::array({"arrival",0,2,lag*.001,.65})})}};
            for (int t = 0; t <= shift + 440; t += 40) {
                auto &p = after[0];
                p = {};
                p.id = "worker-1";
                p.model = "youngFemale";
                p.faceTraits = 42;
                p.temperament = 255;
                p.clip = t ? "idle" : task;
                p.time = t ? .2f : p.clip == "harvest" ? 3.59f : p.clip == "water" ? 3.39f : 1.2f;
                scene.present(t == shift + lag ? cue : empty, 12. + .001*t,
                              {false,false,false,true,1}, {.04,0,t>0}, before, after, effects,
                              [](float,float){ return 0.f; });
                before = after;
            }
            return after[0].smile;
        };
        for (auto task : {"water","harvest","carry"}) {
            const float early = welcome(task,40,0), middle = welcome(task,80,0);
            check(early > .5f && early < middle && middle < .71f &&
                  std::abs(early - welcome(task,40,80)) < .00001f &&
                  welcome(task,400,0) == welcome("idle",400,0), "Unstable welcome after work");
        }
        // The hands are still lowering the crate when a neighbour calls.
        // Look up as the eyes acquire the new target, not on publication.
        for (auto kind : {"arrival","repair","bless"}) {
            wild::acting::VillageScene scene;
            std::vector<WorldActor> before, after(1);
            std::vector<WorldEffect> effects;
            const J empty=J::object();
            const J cue={{"village",J::array({J::array({kind,1,2,0,.65})})}};
            for(int t=0;t<=240;t+=40) {
                auto &p=after[0];
                p={}; p.id="worker-1"; p.model="youngFemale"; p.faceTraits=42;
                p.clip=t ? "idle" : "carry";
                p.time=t ? .2f : 1.2f;
                scene.present(t==120 ? cue : empty,12.+.001*t,{false,false,false,true,1},
                              {.04,0,t>0},before,after,effects,[](float,float){return 0.f;});
                if(t==120) check(p.gazeY<-.30f && !p.gazeX,"Notice cut crate focus");
                if(t==240) check(p.gazeX>.8f,"Observer missed target after delivery");
                before=after;
            }
        }
        // Face to face, little of the rest rhythm is hidden by the head
        // turn itself. Let it return with the other farewell channels.
        {
            wild::acting::VillageScene scene;
            std::vector<WorldActor> before, after(2);
            std::vector<WorldEffect> effects;
            J j={{"exchange",{{"from","worker-a"},{"to","worker-b"},{"at",40.}}},
                 {"rests",{{"worker-a",J::array({.11,-.04})}}}};
            for(int t : {0,40,100,200}) {
                for(int i=0;i<2;++i) {
                    auto &p=after[i];
                    p={}; p.id=i?"worker-b":"worker-a"; p.faceTraits=42+i;
                    p.model="olderFemale"; p.z=2.f*i; p.yaw=i?3.14159265f:0;
                    p.clip=i&&t?"walk":"idle";
                }
                scene.present(j,40.8+.001*t,{false,false,false,true,1},
                              {t==100?.06:t==200?.10:.04,0,t>0},before,after,effects,
                              [](float,float){return 0.f;});
                const float w=t==0 ? 0.f : t==40 ? .104f : t==100 ? .5f : 1.f;
                check(std::abs(after[0].restTurn-.11f*w)<.00001f &&
                      std::abs(after[0].restTilt+.04f*w)<.00001f,"Farewell snapped rest pose");
                before=after;
                j.erase("exchange");
            }
        }
        {
            Campaign game;
            WorldFrame frame;
            WorldControls controls;
            LiveWorld world;
            VisualPublication pub;
            check(pub.begin(1), "begin loose crate");
            auto loose = snapshot(1);
            loose["actors"] = J::array();
            loose["placed"]["crates"] = J::array({{{"id","crate-52"},{"profile","youngFemale"},
                                                    {"x",-3},{"z",9}}});
            for (int i : {1,2}) {
                check(pub.publish(1,i,loose.dump()) &&
                      world.projectPublished(game,frame,controls,pub,pub.read(1),1), "publish loose crate");
                world.interpolatePublished(frame,1);
                const auto &actors = world.actors();
                check(actors.size()==1 && actors[0].id=="crate-52" && actors[0].model=="youngFemale" &&
                      actors[0].clip=="ground-crate" && actors[0].x==-3 && actors[0].y==2.025f &&
                      actors[0].z==9, "loose crate changed on repeated publication");
            }
            auto pickup = snapshot(1);
            pickup["elapsed"] = .1;
            pickup["actors"][0][2] = "carry";
            check(pub.publish(1,3,pickup.dump()) &&
                  world.projectPublished(game,frame,controls,pub,pub.read(1),1), "publish pickup");
            world.interpolatePublished(frame,1);
            check(world.actors().size()==1 && world.actors()[0].clip=="carry", "duplicate crate on pickup");
        }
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
        // A crop uphill should take less downward eye travel. Sample on
        // the task axis, leaving flat ground and unavailable tiles unchanged.
        auto cropEyes=[](float slope, const char *clip, float time) {
            wild::acting::VillageScene scene;
            std::vector<WorldActor> before, after(1);
            std::vector<WorldEffect> effects;
            auto &w=after.front();
            w.model="youngFemale"; w.id="worker-1"; w.clip=clip; w.time=time;
            w.faceTraits=wild::acting::faceTraits(w.id);
            w.y=2.025f; w.yaw=1.57079633f; w.scale=1; w.x=1; w.z=0;
            scene.present(J::object(),1.,{false,false,false,true,1},{0,0,false},
                          before,after,effects,[&](float x,float){return 2.f+slope*(x-1);});
            return w.gazeY;
        };
        const float flat=cropEyes(0,"water",1.4f);
        check(cropEyes(.2f,"water",1.4f)>flat+.08f && cropEyes(-.2f,"water",1.4f)<flat-.08f,
              "Water eyes ignored crop elevation");
        check(cropEyes(NAN,"water",1.4f)==flat && cropEyes(.01f,"water",1.4f)==flat,
              "Missing or level ground changed focus");
        check(std::abs(cropEyes(.2f,"plant",3.8f)-cropEyes(.2f,"water",0))<.001f,
              "Crop elevation broke can handoff");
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
        check(world.actors()[0].load.field && world.actors()[0].gazeY<-.4f,
              "Growth interrupted watering focus");
        const auto carried=grow["actors"][2];
        grow["actors"][2][2]="plant";
        grow["actors"][2][6]=.28;
        sample(1.64);
        check(world.actors()[2].load.field && world.actors()[2].gazeY<-.4f,
              "Growth interrupted furrow");
        grow["actors"][2]=carried;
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
        check(!world.actors()[0].load.field, "Raid did not preempt work");
        check(world.actors()[1].lift == 0, "Raid must preempt a glance before flight starts");
        grow["actors"][1][2] = "run";
        sample(6.7);
        check(world.actors()[1].clip == "run" && !world.actors()[1].glance, "Flight must retain its pose");
        grow["raid"] = false;
        grow["actors"][1][2] = "idle";
        grow["gesture"]["at"] = 10.;
        sample(10.9);
        check(world.actors().size() == 4 && !world.actors()[1].lift, "Late publication replayed a glance");
        // A spell suspends the rest rows of all bystanders at once.
        const auto previousSpell=grow["gesture"];
        grow["gesture"]=nullptr;
        grow["rests"]={{"worker-2",{.12,-.05}}};
        sample(11.);
        sample(11.20);
        check(world.actors()[1].restTurn==.12f,"Bystander not settled before cast");
        grow.erase("rests");
        grow["gesture"]={{"kind","growth"},{"at",11.24},
                         {"origin",{{"x",22},{"z",24},{"y",2}}},
                         {"contact",{{"x",22},{"z",24},{"y",0}}}};
        sample(11.24);
        const auto restingTurn=world.actors()[1].restTurn;
        check(restingTurn>.10f && restingTurn<.12f,"Spell cut idle bystander");
        sample(11.24);
        check(world.actors()[1].restTurn==restingTurn,"Duplicate advanced idle release");
        sample(11.45);
        check(!world.actors()[1].restTurn,"Rest outlived handover");
        grow["gesture"]=nullptr;
        grow["rests"]={{"worker-2",{.12,-.05}}};
        sample(11.49);
        check(world.actors()[1].restTurn>0 && world.actors()[1].restTurn<.02f,"Rest resumed abruptly");
        sample(11.70);
        check(world.actors()[1].restTurn==.12f,"Rest missed return");
        grow.erase("rests");
        grow["gesture"]=previousSpell;
        // A final published gesture can outlive its on-screen actor by
        // one frame. Do not lose a one-shot arrival at that boundary.
        grow["gesture"]["at"] = 11.8;
        grow["actors"][0][2] = "idle";
        grow["actors"][1][5] = -1.57;
        grow["rests"] = {{"worker-1",{.09,-.04}}};
        sample(13.99);
        check(world.actors().size()==4 && !world.actors()[0].restTurn,"Rest preempted visible cast");
        grow["village"] = J::array({J::array({"arrival",2,4,0,.65})});
        sample(14);
        const bool resumedAtExpiry=world.actors().size()==3 && world.actors()[0].restTurn==.09f;
        grow["gesture"] = nullptr;
        grow.erase("rests");
        grow.erase("village");
        sample(14.4);
        check(!world.actors()[0].lift && world.actors()[1].lift > 0, "Only a neighbour notices arrival");
        check(resumedAtExpiry,"Expired cast blocked rest");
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
        const auto waterFace=world.actors()[0];
        for (auto kind : {"growth","multiply"}) {
            grow["gesture"]={{"kind",kind},{"at",35.9},{"origin",nullptr},
                             {"contact",{{"x",2},{"z",3},{"y",2}}}};
            sample(36.);
            const auto &face=world.actors()[0];
            check(world.actors().back().castActing && face.blink==waterFace.blink &&
                  face.gazeY==waterFace.gazeY && face.mouth==waterFace.mouth,
                  "Summon interrupted a splash on a working face");
        }
        grow["gesture"]=nullptr;
        const auto waterTime=grow["actors"][0][6];
        grow["actors"][0][6]=.9;
        grow["village"]=J::array({J::array({"splash",2,4.83,.19,.55})});
        sample(36.05);
        check(!world.worldEffects().empty() && world.worldEffects().back().kind=="village-splash" &&
              world.worldEffects().back().toX<1.8f && world.worldEffects().back().toZ>4.44f,
              "Published water lost its visible source");
        hud.speed=5;
        sample(36.1);
        check(!world.worldEffects().empty() && !world.worldEffects().back().toZ,"Fast play retained a stream");
        grow["actors"][0][6]=waterTime;
        check(!world.actors()[0].gazeY,"Fast play retained a contact");
        hud.speed=1;
        grow["actors"][0][2]="harvest";
        grow["village"]=J::array({J::array({"leaf",2,4,.31,.55})});
        sample(36.2);
        const float firstPick=world.actors()[0].smile;
        check(firstPick>.10f,"Harvest effort masked the pick");
        grow["gesture"]={{"kind","growth"},{"at",36.1},{"origin",nullptr},
                         {"contact",{{"x",2},{"z",3},{"y",2}}}};
        sample(36.2);
        check(world.actors()[0].smile==firstPick,"A cast erased the harvest smile");
        grow["gesture"]=nullptr;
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
        grow["actors"][0]["motionPhase"]=.64;
        sample(37.12);
        grow["actors"][0]["motionPhase"]=.69;
        grow["elapsed"]=37.17;
        check(pub.publish(2,++seq,grow.dump()) &&
              world.projectPublished(game,frame,controls,pub,pub.read(2),2),"Gait publication");
        world.interpolatePublished(frame,.025f);
        const auto &moving=world.actors().at(0);
        check(std::abs(moving.gaitSample-.665f)<.00001f && std::abs(moving.time-.02333333f)<.00001f,
              "Wrapped phase jumped or changed canonical time");
        world.interpolatePublished(frame,1.f);
        check(world.actors()[0].gaitSample<0,"Wrapped sample survived target");
        grow["actors"][0].erase("motionPhase");
        grow["actors"][0]["status"]="attacking";
        grow["actors"][0]["animation"]="Charged_Upward_Slash";
        grow["actors"][0]["attackRemaining"]=.5;
        grow["actors"][0]["attackId"]="attack-21";
        sample(37.2);
        check(world.actors().at(0).stance==WorldActor::Stance::none,"Attacking with a reaction");
        // Keep the published bearing separate from the displayed partial yaw.
        // The middle sample of a half turn alone cannot identify its destination.
        {
            double at=37.25;
            for (float end : {3.14159265f,-3.14159265f,3.14f,-3.14f}) {
                grow["actors"]=J::array({J{{"id","animal-9"},{"species","rhino"},{"status","walking"},
                                             {"x",2.0},{"z",4.0},{"heading",0.0},{"motionPhase",.45}}});
                sample(at);
                auto &exitRow=grow["actors"][0];
                exitRow["status"]="retreating";
                exitRow["motionPhase"]=.35;
                exitRow["heading"]=end;
                exitRow["z"]=3.848;
                grow["elapsed"]=at+.04;
                check(pub.publish(2,++seq,grow.dump()) &&
                      world.projectPublished(game,frame,controls,pub,pub.read(2),2),"Exit publication");
                if (std::abs(end)>3.141f) {
                    for (int repeat=0;repeat<2;++repeat) {
                        world.interpolatePublished(frame,0);
                        const auto &prior=world.actors().at(0);
                        check(!prior.halfExit && prior.clip=="walk" && prior.stance==WorldActor::Stance::none &&
                              prior.yaw==0 && prior.z==4,"Paused publication consumed the reversal");
                    }
                }
                world.interpolatePublished(frame,.02f);
                const auto middle=world.actors().at(0);
                check(middle.halfExit==(std::abs(end)>3.141f) &&
                      std::abs(middle.yaw-.5f*end)<.00001f && std::abs(middle.z-3.924f)<.00001f,
                      "Half turn changed interpolation or matched a nearby angle");
                world.interpolatePublished(frame,0);
                const auto &held=world.actors().at(0);
                check(held.halfExit==middle.halfExit && held.yaw==middle.yaw && held.z==middle.z,
                      "Paused reversal drifted");
                world.interpolatePublished(frame,1);
                const auto &done=world.actors().at(0);
                check(!done.halfExit && done.yaw==end && done.z==3.848f,"Stale reversal after blend");
                at+=.12;
            }
        }
        world.enableNativeAnimals(false);
        grow.erase("nativeAnimals");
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
        // Crop route turn, native-saves330, translated into the test terrain.
        // Match both publication traces, with and without a stationary Carry sample.
        {
            const auto saved=row;
            constexpr float source=1.2570495f, goal=-1.57079633f;
            for (int wait:{0,1}) {
                const double at=38.35+.30*wait;
                row=J::array({"worker-12","youngFemale","harvest",2.,4.,source,3.525,0,"person-11"});
                partialStep(at,3.525,1);
                check(world.actors()[0].load.field && !world.actors()[0].load.pickup,"Missing crop");
                row[2]="carry";
                if (wait) {
                    partialStep(at+.05,0,1);
                    const auto &p=world.actors()[0];
                    check(p.load.carry && p.load.planted==1 && p.load.rise==1 && p.yaw==source,
                          "First stationary Carry changed the root");
                }
                row[3]=1.946;
                row[5]=goal;
                partialStep(at+.05*(1+wait),.075,0);
                for (int n=0;n<=5;++n) {
                    if (n) world.interpolatePublished(frame,.010f);
                    const auto &a=world.actors()[0];
                    const float u=n*.2f;
                    check(a.load.carry && a.step.from==WorldActor::Step::box &&
                          std::abs(a.step.target-.1935f)<.00001f &&
                          std::abs(a.x-(2.f-.054f*u))<.00001f &&
                          std::abs(a.time-.075f*(wait?u:1.f))<.00001f &&
                          std::abs(a.load.planted-(1.f-.05f*u/.17f))<.00001f,
                          "Wrong crop stride anchor, clock or root");
                    check(std::abs(a.yaw-(source+(goal-source)*u/3.f))<.00001f,
                          "Crop pivot completed in one publication");
                }
                for (int n=2;n<=3;++n) {
                    row[3]=2.-.054*n;
                    partialStep(at+.05*(n+wait),.075*n,1);
                    const auto &a=world.actors()[0];
                    check(std::abs(a.yaw-(source+(goal-source)*n/3.f))<.00001f &&
                          std::abs(a.time-.075f*n)<.00001f,"Lost crop pivot or phase");
                }
            }
            row=saved;
        }
        partialStep(39.,0,1);
        partialStep(39.05,.075,1);
        check(!world.actors()[0].load.pickup,"Ordinary harvest changed");
        partialStep(39.1,0,1);
        partialStep(39.15,.27,1);
        check(world.actors()[0].load.pickup,"Missed crate cadence");
        for(int i=2;i<=13;++i)partialStep(39.1+.05*i,.27*i,1);
        check(world.actors()[0].load.pickup,"Lost pickup");
        check(world.actors()[0].gazeY<-.32f,"Dropped gaze before taking crate");
        row[2]="carry";
        partialStep(39.8,1.3,0);
        check(world.actors()[0].load.planted==1&&world.actors()[0].load.rise==0,"Pickup did not meet the crate");
        world.interpolatePublished(frame,1);
        const float taking=world.actors()[0].mouth;
        check(world.actors()[0].gazeY<-.24f,"Crate lost attention on lift");
        for(int i=1;i<=5;++i)partialStep(39.8+.05*i,1.3,1);
        check(world.actors()[0].load.planted==1 && world.actors()[0].load.rise==1,"Gate held an airborne foot");
        check(world.actors()[0].mouth<taking*.65f && !world.actors()[0].gazeY,"Gate froze lifting effort");
        for(int i=1;i<=5;++i){
            row[3]=2.1+.08*i;
            row[5]=.08*i;
            partialStep(40.05+.05*i,1.3+.075*i,1);
        }
        check(!world.actors()[0].load.planted,"Walk failed to resume");
        check(world.actors()[0].gazeX>.2f,"Carrier did not look into bend");
        row[3]=2.54;
        row[5]=.44;
        partialStep(40.325,1.7125,.0125f);
        hud.paused=true;
        partialStep(40.325,1.7125,0);
        const auto gaze=world.actors()[0].gazeX;
        check(gaze>.2f,"Pause cancelled path gaze");
        partialStep(40.325,1.7125,0);
        check(gaze==world.actors()[0].gazeX,"Pause moved path gaze");
        hud.paused=false;
        // The guardian can draw an idle observer, never take the bend
        // away from the carrier, even on a repeated publication.
        grow["gesture"]={{"kind","growth"},{"at",40.325},
                         {"origin",{{"x",0},{"z",6},{"y",1}}},
                         {"contact",{{"x",2},{"z",3},{"y",2}}}};
        partialStep(40.325,1.7125,1);
        check(world.actors()[0].gazeX==gaze,"Summon reset carrier gaze");
        row[3]=2.56;
        row[5]=.46;
        partialStep(40.3375,1.73125,1);
        check(world.actors()[0].gazeX>.2f && !world.actors()[0].load.planted,
              "Carrier lost bend during summon");
        grow["gesture"]=nullptr;
        const auto loaded=world.actors()[0];
        row[5]=0;
        row[2]="idle";
        partialStep(40.35,0,0);
        const auto lowering=world.actors()[0];
        check(loaded.gazeX>.2f && lowering.gazeX==loaded.gazeX && lowering.smile==loaded.smile,
              "Dropped gaze or effort before lowering the crate");
        world.interpolatePublished(frame,.008f);
        const auto halfway=world.actors()[0];
        world.interpolatePublished(frame,1);
        const auto released=world.actors()[0];
        check(std::abs(halfway.gazeX-.5f*(loaded.gazeX+released.gazeX))<.001f &&
              std::abs(halfway.smile-.5f*(loaded.smile+released.smile))<.001f,
              "Crate expression diverged from the hands");
        check(world.actors()[0].load.release>0,"Release missing");
        check(released.gazeY<0 && std::abs(halfway.gazeY-.5f*(loaded.gazeY+released.gazeY))<.001f,
              "Crate gaze did not follow the grip");
        for (auto clip : {"walk","run"}) {
            auto holding=released;
            holding.load.release=.34f;
            holding.gazeY=0;
            wild::acting::expressWork(holding,false,40.4);
            auto moving=holding;
            moving.clip=clip;
            moving.load.release=0;
            moving.step.from=wild::acting::Step::box;
            moving.step.age=wild::acting::releaseAge(.34f);
            moving.gazeY=0;
            wild::acting::expressWork(moving,false,40.4);
            check(holding.gazeY<-.3f && moving.gazeY==holding.gazeY,"Lost lowering gaze on restart");
            for (int mode=0; mode<3; ++mode) {
                moving.gazeY=0;
                if (mode==2) moving.step.age=.18f;
                wild::acting::expressWork(moving,mode==0,mode==1 ? -1. : 40.5);
                check(moving.gazeY==0,"Lowering gaze leaked into a different task");
            }
        }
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
        check(!world.actors()[0].load.planted && !world.actors()[0].gazeX && !world.actors()[0].gazeY,
              "Reduced motion retained a transition");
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
        // A settled stride isolates ordinary braking from tool release.
        partialStep(40.95,.405,1);
        row[2]="idle";
        partialStep(41.,1.,1);
        row[2]="walk";
        partialStep(41.05,2.85,0);
        // The last idle publication arrived only 50 ms into braking.
        check(step().from==Step::walk && step().halt==Step::rest && step().age==0 &&
              std::abs(step().haltAge-.05f)<1e-5f,"Restart missed partial braking");
        world.interpolatePublished(frame,.025f);
        check(std::abs(step().age-.025f)<1e-5f,"Start lost partial publication");
        partialStep(41.10,.05,1);
        check(std::abs(step().age-.10f)<1e-5f,"Step lost unfinished time");
        partialStep(41.10,.05,1);
        check(std::abs(step().age-.10f)<1e-5f,"Duplicate advanced step");
        partialStep(41.20,.20,1);
        // Restarting a stride follows the 210 ms gait transition. Cross its
        // end, then check retirement at the next publication.
        partialStep(41.22,.23,1);
        check(step().halt==Step::rest && std::abs(step().age-.22f)<1e-5f,
              "Restart lost its final interval");
        partialStep(41.25,.275,1);
        check(step().from==Step::none,"Step did not finish");
        row[2]="alert";
        partialStep(41.30,.04,0);
        check(step().from==Step::walk && step().age==0,"Alert snapped");
        world.interpolatePublished(frame,1);
        row[2]="getup";
        partialStep(41.35,.1,1);
        check(step().from==Step::none,"Recovery inherited a transition");
        row[2]="idle";partialStep(41.40,.1,1);
        row[2]="walk";partialStep(41.45,.2,0);
        check(step().from==Step::rest && step().halt==Step::none && step().age==0,
              "Start missed last displayed rest");
        world.interpolatePublished(frame,.05f);
        row[2]="alert";partialStep(41.50,.01,0);
        check(step().from==Step::walk && step().halt==Step::rest && step().age==0 &&
              std::abs(step().haltAge-.05f)<1e-5f,"Cancel missed partial start");
        world.interpolatePublished(frame,1);
        row[2]="carry";
        partialStep(41.60,.4,1);
        row[2]="idle";
        partialStep(41.65,0,1);
        row[2]="run";
        partialStep(41.70,.03,0);
        check(step().from==Step::box && step().age>.012f,"Short gate lost hand release");
        world.interpolatePublished(frame,1);
        // A confirmed task can end directly in an urgent run or after one idle tick.
        for (auto work : {Step::water, Step::harvest}) {
            const double at = work == Step::water ? 41.705 : 41.725;
            row[2] = work == Step::water ? "water" : "harvest";
            partialStep(at, work == Step::water ? 3.39 : 3.59, 1);
            row[2] = "idle";
            partialStep(at+.005, .04, 1);
            row[2] = "run";
            partialStep(at+.010, .015, 0);
            check(step().from == work && std::abs(step().age-.005f)<.00001f,
                  "Short rest lost work release before run");
            world.interpolatePublished(frame,1);
        }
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
        row[2]="walk";partialStep(42.15,.42,1);
        row[2]="water";partialStep(42.20,.02,1);
        check(step().from==Step::none,"Reduced can entry");
        grow["raid"]=true;
        row[2]="run";
        partialStep(42.4,2./3.-.002,1);
        const float held=world.actors()[0].mouth;
        partialStep(42.404,.002,1);
        check(std::abs(held-.46f)<1e-5f && held==world.actors()[0].mouth,
              "Reduced raid expression moved with legs");
        grow["raid"]=false;
        prefs.reduced=false;
        controls.open(frame,game,prefs);
        // Repeated route changes before opening the hand completely.
        row[2]="water";partialStep(42.49,3.39,1);
        row[2]="idle";partialStep(42.52,.1,1);
        check(step().from==Step::water,"Lost release at rest");
        row[2]="walk";partialStep(42.55,.25,0);
        check(step().from==Step::water && std::abs(step().age-.0237f)<1.e-5f,"Restarted pour on departure");
        world.interpolatePublished(frame,1);
        row[2]="idle";partialStep(42.60,1.,0);
        check(step().from==Step::water && std::abs(step().age-.076154f)<1e-5f,
              "Braking skipped the release");
        world.interpolatePublished(frame,1);
        row[2]="walk";partialStep(42.65,2.85,0);
        check(step().from==Step::water && std::abs(step().age-.0862f)<1e-5f,
              "Restart lost the partial grip");
        world.interpolatePublished(frame,1);
        for (auto model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
            row[1]=model;
            row[2]="plant";
            const auto &p=world.actors();
            const auto now=43.+double(seq);
            for (bool running : {true,false}) {
                const double clock=now-(running?5.5:5.);
                row[2]=running?"run":"walk";
                partialStep(clock,.42,1);
                row[2]="plant";
                partialStep(clock+.05,0,0);
                check(step().from==(running?Step::run:Step::walk) && step().age==0 &&
                      p[0].load.field, "Sowing lost the incoming stride");
                world.interpolatePublished(frame,.025f);
                partialStep(clock+.10,.05,1);
                check(std::abs(step().age-.10f)<1e-5f,"Sowing restarted during approach");
                partialStep(clock+.20,.21,1);
                check(step().from!=Step::none,"Sowing lost the interpolated release");
                partialStep(clock+.25,.26,1);
                check(step().from==Step::none,"Sowing delayed the hoe");
                // A skipped publication can hide the first Plant key.
                // Keep the last stride at blend zero, then meet the task clock.
                row[2]=running?"run":"walk";
                partialStep(clock+.30,.42,1);
                row[2]="plant";
                partialStep(clock+.38,.06,0);
                check(step().from==(running?Step::run:Step::walk) && step().age==0 &&
                      p[0].time==0,"Skipped sowing entry lost stride");
                world.interpolatePublished(frame,.04f);
                check(std::abs(p[0].time-.03f)<.00001f && std::abs(step().age-.04f)<.00001f,
                      "Late sowing clock did not follow hands");
                world.interpolatePublished(frame,1);
                check(std::abs(p[0].time-.06f)<.00001f,"Changed sowing phase");
                row[2]=running?"run":"walk";
                partialStep(clock+.42,.50,1);
                row[2]="plant";
                partialStep(clock+.44,.06,0);
                check(step().from==Step::none,"Sowing exceeded available time");
                row[2]=running?"run":"walk";
                partialStep(clock+.45,.52,1);
                row[2]="plant";
                partialStep(clock+.46,.17,0);
                check(step().from==Step::none && std::abs(p[0].time-.17f)<.00001f,
                      "Late view restarted the tool");
            }
            for (auto from : {Step::run,Step::walk,Step::rest}) {
                double clock=now-(from==Step::run?4.5:from==Step::walk?4.:3.5);
                row[2]=from==Step::run?"run":from==Step::walk?"walk":"idle";
                partialStep(clock,.42,1);
                row[2]="water";partialStep(clock+.05,0,0);
                check(step().from==from && step().age==0 &&
                      p[0].load.field,"Lost starting pour");
                world.interpolatePublished(frame,.025f);
                partialStep(clock+.10,.05,1);
                check(std::abs(step().age-.10f)<1e-5f,"Lost partial approach");
                partialStep(clock+.10,.05,1);
                check(std::abs(step().age-.10f)<1e-5f,"Duplicate advanced approach");
                partialStep(clock+.20,.15,1);
                partialStep(clock+.30,.25,1);
                partialStep(clock+.35,.30,1);
                check(step().from==Step::none,"Approach never returned to water");
                row[2]="plant";partialStep(clock+.40,3.78,1);
                row[2]="water";partialStep(clock+.45,0,1);
                check(step().from==Step::none,"Plant repeated can reach");
            }
            for (auto from : {Step::rest,Step::run,Step::walk}) for (bool pickup : {false,true}) {
                double clock=now-(pickup?.5:1.)-(from==Step::rest?2.:from==Step::run?1.:0.);
                double rate=(row[1]=="youngFemale" || row[1]=="youngMale"?1.5:1.)*(pickup?3.6:1.);
                row[2]=from==Step::rest?"idle":from==Step::run?"run":"walk";
                partialStep(clock,from==Step::run?.65:2.85,1);
                row[2]="harvest";partialStep(clock+.05,0,0);
                check(step().from==from && step().age==0,"Lost harvest approach");
                world.interpolatePublished(frame,1);
                partialStep(clock+.10,.05*rate,1);
                check((from==Step::rest ? step().from==Step::none : std::abs(step().age-.10f)<1e-5f) && p[0].load.pickup==pickup,"Wrong crop rate");
                partialStep(clock+.10,.05*rate,1);
                check(from==Step::rest ? step().from==Step::none : std::abs(step().age-.10f)<1e-5f,"Repeated harvest advanced");
                partialStep(clock+.20,.15*rate,1);
                partialStep(clock+.25,.20*rate,1);
                partialStep(clock+.30,.25*rate,1);
                check(step().from==Step::none && p[0].load.pickup==pickup,"Harvest handoff persisted");
            }
            // One publication can span the last reach and the start of
            // pouring. The can must appear at the grip, not a frame early.
            row[2]="plant";
            const float pourRate=(row[1]=="youngFemale" || row[1]=="youngMale")?1.5f:1.f;
            // Four ticks can span the last reach and first pour.
            partialStep(now-.58,3.8-.12*pourRate,1);
            const auto priorGap=p[0].time;
            row[2]="water";partialStep(now-.42,.04*pourRate,0);
            check(p[0].clip=="plant" && p[0].time==priorGap,"Skipped reach flashed the can");
            world.interpolatePublished(frame,.08f);
            check(p[0].clip=="plant" && std::abs(p[0].time-(3.8f-.04f*pourRate))<.00001f,
                  "Skipped reach lost its work clock");
            world.interpolatePublished(frame,.04f);
            check(p[0].clip=="water" && p[0].time<.000001f,"Skipped reach missed the grip");
            world.interpolatePublished(frame,1);
            check(std::abs(p[0].time-.04f*pourRate)<.00001f,"Skipped reach changed the pour");
            row[2]="plant";
            partialStep(now-.40,3.8-.06*pourRate,1);
            const auto priorReach=p[0];
            row[2]="water";
            partialStep(now-.32,.02*pourRate,0);
            check(p[0].clip=="plant" && p[0].time==priorReach.time && p[0].gazeX==priorReach.gazeX,
                  "Can appeared before hands closed");
            world.interpolatePublished(frame,.04f);
            check(p[0].clip=="plant" && std::abs(p[0].time-(3.8f-.02f*pourRate))<.00001f,
                  "Lost the final reach");
            world.interpolatePublished(frame,.02f);
            check(p[0].clip=="water" && p[0].time>=0 && p[0].time<.000001f,"One frame late at the grip");
            world.interpolatePublished(frame,.01f);
            check(p[0].clip=="water" && std::abs(p[0].time-.01f*pourRate)<.00001f,
                  "Missed the first pour");
            world.interpolatePublished(frame,1);
            check(std::abs(p[0].time-.02f*pourRate)<.00001f,"Changed pour phase");
            // The previous view may itself be halfway through the reach.
            row[2]="plant";partialStep(now-.30,3.8-.06*pourRate,1);
            row[2]="water";partialStep(now-.22,.02*pourRate,.04f);
            const auto midway=p[0].time;
            partialStep(now-.18,.06*pourRate,0);
            check(p[0].clip=="plant" && p[0].time==midway,"New pour cut an unfinished reach");
            world.interpolatePublished(frame,.02f);
            check(p[0].clip=="water" && std::abs(p[0].time-.02f*pourRate)<.00001f,
                  "New pour replayed the reach");
            world.interpolatePublished(frame,1);
            row[2]="plant";partialStep(now-.12,3.77,1);
            row[2]="water";partialStep(now-.10,.10,0);
            check(p[0].clip=="water" && p[0].time==.10f,"Replayed unrelated reach");
            row[2]="plant";
            partialStep(now,1.12,1);
            check(p[0].load.field && p[0].gazeY<-.2f && !p[0].mouth,"Seed focus");
            partialStep(now+.05,3.54,1);
            check(p[0].gazeX<-.2f && p[0].time==3.54f,"Can anticipation");
            partialStep(now+.06,3.8,1);
            const float atCan=p[0].gazeY;
            row[2]="water";
            partialStep(now+.07,0.,1);
            check(atCan<-.1f && std::abs(atCan-p[0].gazeY)<1.e-5f,"Crop gaze jumped at handoff");
            partialStep(now+.1,.57,1);
            check(p[0].gazeX<-.15f && p[0].gazeY<-.18f && !p[0].mouth,"Lost pour");
            partialStep(now+.12,1.85,1);
            check(p[0].gazeY < -.75f, "Looked past crop during watering");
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
            // Pausing republishes the last destination with a zero gap.
            // Only part of that destination may have reached the screen.
            const double rate=(row[1]=="youngFemale" || row[1]=="youngMale")?5.4:3.6;
            row[2]="harvest";
            const double stamp=now+.65;
            partialStep(stamp,0,1);
            for (int k=1; k<=4; ++k)
                partialStep(stamp+.10*k,rate*.10*k,1);
            check(p[0].load.pickup,"Pickup setup");
            partialStep(stamp+.43,rate*.43,.015f);
            check(p[0].load.pickup && p[0].time<rate*.43-.01,"Partial pickup setup");
            hud.paused=true;
            for (int repeat=0;repeat<2;++repeat) {
                partialStep(stamp+.43,rate*.43,0);
                check(p[0].load.pickup && std::abs(p[0].time-rate*.43)<.00001,"Pause released pickup");
            }
            hud.paused=false;
            const double last=3.55/rate;
            for (double t=.48; t<last; t+=.05) partialStep(stamp+t,rate*t,1);
            partialStep(stamp+last,3.55,1);
            check(p[0].load.pickup,"Resume dropped pickup");
            row[2]="carry";
            partialStep(stamp+last+.05,0,.025f);
            check(p[0].load.carry && p[0].load.rise<.15f,"Partial lift setup");
            hud.paused=true;
            for (int repeat=0;repeat<2;++repeat) {
                partialStep(stamp+last+.05,0,0);
                check(p[0].load.carry && std::abs(p[0].load.rise-.05f/.18f)<.00001f,"Paused lift moved");
            }
            hud.paused=false;
            partialStep(stamp+last+.10,0,1);
            check(std::abs(p[0].load.rise-.10f/.18f)<.00001f,"Lift resumed at wrong phase");
        }
        // Interrupt effort without delaying the raid, the feet or the pose owner.
        for (auto model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
            const double now=300.+double(seq);
            row[1]=model;
            row[2]="harvest";
            grow["raid"]=false;
            partialStep(now,1.58,1);
            const auto exertion=world.actors()[0];
            row[2]="run";
            grow["raid"]=true;
            partialStep(now+.05,.03,0);
            const auto &a=world.actors()[0];
            check(a.clip=="run" && a.time==.03f && !a.load.field &&
                  std::abs(a.mouth-exertion.mouth)<.00001f && std::abs(a.smile-exertion.smile)<.00001f,
                  "Raid lost exertion or held work pose");
            world.interpolatePublished(frame,.025f);
            const auto mid=world.actors()[0].mouth;
            world.interpolatePublished(frame,1);
            check(mid>exertion.mouth && mid<world.actors()[0].mouth,"Raid breath skipped");
            // The stride wraps at 2/3 s. Breath belongs to the confirmed
            // scene clock and must not restart with the legs.
            partialStep(now+.685,2./3.-.002,1);
            const float exhale=world.actors()[0].mouth;
            partialStep(now+.689,.002,1);
            const float inhale=world.actors()[0].mouth;
            check(std::abs(inhale-exhale)<.0021f,"Raid breath reset with stride");
            hud.paused=true;
            partialStep(now+.689,.002,1);
            check(inhale==world.actors()[0].mouth,"Paused raid breath drift");
            hud.paused=false;
            grow["raid"]=false;
            row[2]="water";
            partialStep(now+.10,.57,1);
            row[2]="alert";
            partialStep(now+.15,.04,0);
            check(world.actors()[0].gazeY<-.18f,"Alert skipped eye withdrawal");
            world.interpolatePublished(frame,1);
            check(!world.actors()[0].gazeY,"Alert kept task gaze");
            row[2]="water";
            partialStep(now+.2,.57,1);
            row[2]="alert";
            partialStep(now+.6,.04,0);
            check(!world.actors()[0].gazeY,"Late alarm replayed previous work");
        }
        // A raid can interrupt a bend before the first running sample.
        // Match by worker even when the publication changes drawing order.
        grow["actors"]=J::array();
        int slot=0;
        for(auto model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
            grow["actors"].push_back(J::array({"worker-bend-"+std::to_string(slot),model,"walk",2+slot,3,0,.2,0}));
            ++slot;
        }
        sample(785.);
        for(int k=0;k<4;++k) {
            auto &w=grow["actors"][k];
            w[3]=2.05+k;
            w[5]=k%2 ? -.10 : .10;
            w[6]=.25;
        }
        sample(785.05);
        const auto corner=world.actors();
        for(auto &w:grow["actors"]) {
            w[2]="run";
            w[6]=.03;
        }
        std::reverse(grow["actors"].begin(),grow["actors"].end());
        grow["raid"]=true;
        grow["elapsed"]=785.1;
        check(pub.publish(2,++seq,grow.dump()) &&
              world.projectPublished(game,frame,controls,pub,pub.read(2),2),"Bend publication");
        for(float t:{0.f,.5f,1.f}) {
            world.interpolatePublished(frame,t==0 ? 0.f : .025f);
            for(int k=0;k<4;++k) {
                const auto &p=corner[3-k], &a=world.actors()[k];
                check(p.id==a.id && std::abs(p.gazeX)>.20f && a.clip=="run" && a.time==.03f &&
                      a.step.from==Step::none,"Bend lost route or delayed raid");
                check(std::abs(a.gazeX-p.gazeX*(1-t)*(1-t))<.00001f,"Raid snapped gaze after bend");
            }
        }
        grow["raid"]=false;
        // A short publication gap inside a continuous turn should not
        // send the eyes to centre and straight back into the same bend.
        for(auto clip:{"walk","run","carry"}) {
            grow["actors"]=J::array({J::array({"worker-turn","youngFemale",clip,2,3,0,.1,0})});
            auto &w=grow["actors"][0];
            const double at=clip==std::string_view("walk") ? 786. :
                            clip==std::string_view("run") ? 787. : 788.;
            sample(at);
            auto move=[&](double dt,double yaw){
                w[3]=2.+dt;w[5]=yaw;w[6]=.1+dt;
                sample(at+dt);
                return world.actors()[0].gazeX;
            };
            const auto eye=move(.05,.1);
            check(eye>.2f && move(.21,.42)>=eye,"Skipped turn reset gaze");
            check(move(.37,.1)==0 && move(.53,-.22)==0,"Blind turn invented gaze");
            check(move(.58,-.32)<-.2f && move(.90,-.96)==0,"Late route kept gaze");
        }
        // An unseen marker must neither cut a conversation nor consume
        // the next glance. An eligible repair still wins over an arrival.
        grow["actors"]=J::array({J::array({"worker-1","olderMale","idle",2,3,0,.2,0}),
                                 J::array({"worker-2","youngFemale","idle",4,3,0,.2,0})});
        grow["exchange"]={{"from","worker-1"},{"to","worker-2"},{"at",790.}};
        sample(790.55);
        check(world.actors()[0].lift>0,"No greeting before notice");
        auto pausePair=[&](double at) {
            const auto pose = world.actors();
            hud.paused=true;
            for (int repeat=0;repeat<2;++repeat) {
                sample(at);
                for (int k=0;k<2;++k) {
                    const auto &a=pose[k], &b=world.actors()[k];
                    check(a.glance==b.glance && a.lift==b.lift && a.gazeX==b.gazeX && a.gazeY==b.gazeY &&
                          a.torsoTurn==b.torsoTurn && a.torsoTilt==b.torsoTilt && a.smile==b.smile &&
                          a.blink==b.blink && a.mouth==b.mouth,"Paused pair lost its expression");
                }
            }
            hud.paused=false;
        };
        pausePair(790.55);
        grow["village"]=J::array({J::array({"arrival",40,40,0,.65}),J::array({"repair",2,1,0,.65})});
        sample(790.6);
        check(world.actors()[0].lift>0,"Unseen notice interrupted conversation");
        grow["village"]=J::array({J::array({"arrival",2,5,0,.65}),J::array({"repair",2,5,0,.65})});
        sample(790.7);
        const auto turn=world.actors()[0].glance;
        check(turn>.5f,"Cut greeting on repair");
        grow.erase("village");
        sample(790.81);
        check(std::abs(world.actors()[0].glance-.5f*turn)<.005f,"Did not settle toward repair");
        pausePair(790.81);
        hud.paused=true;
        grow["exchange"]["at"]=789.95;
        sample(790.81);
        check(!world.actors()[1].glance,"Replaced exchange started while paused");
        grow["exchange"]["at"]=790.;
        hud.paused=false;
        sample(791.09);
        check(world.actors()[0].gazeY<-.3f && !world.actors()[1].lift,"Visible repair lost priority");
        sample(791.85);
        check(!world.actors()[1].lift && !world.actors()[1].glance,"Replayed reply after repair");
        hud.paused=true;
        grow["exchange"]["at"]=793.;
        sample(793.6);
        sample(793.6);
        check(!world.actors()[0].glance && !world.actors()[1].glance,"New greeting during pause");
        hud.paused=false;
        grow.erase("exchange");
        grow["village"]=J::array({J::array({"repair",40,40,0,.65}),J::array({"bless",2,5,0,.65})});
        sample(795.);
        grow.erase("village");
        sample(795.37);
        check(world.actors()[0].gazeY>0 && !world.actors()[1].lift,"Distant repair hid blessing");
        // Three simultaneous village cues and two tied observers.
        grow["actors"]=J::array({J::array({"worker-2","youngFemale","idle",2,3,0,.2,0}),
                                 J::array({"worker-1","olderMale","idle",2,3,0,.2,0})});
        const auto cues=J::array({J::array({"bless",2,5,0,.65}),J::array({"arrival",2,5,0,.65}),
                                  J::array({"repair",2,5,0,.65})});
        for (int i=0;i<2;++i) {
            double at=800.+4*i;
            grow["village"]=cues;
            if (i) {
                std::reverse(grow["village"].begin(),grow["village"].end());
                std::reverse(grow["actors"].begin(),grow["actors"].end());
            }
            sample(at);
            grow.erase("village");
            sample(at+.39);
            check(world.actors()[1-i].gazeY<-.3f && !world.actors()[i].lift,"Unstable observer or priority");
            sample(at+.63);
            check(!world.actors()[1-i].smile,"Smiled during inspection");
            sample(at+.83);
            check(world.actors()[1-i].smile>.25f,"Repair approval missing");
        }
        auto blessing=[&](double at){
            grow["village"]=J::array({cues[0]});
            sample(at);
            grow.erase("village");
            sample(at+.4);
            auto first=world.actors()[0].gazeY;
            sample(at+.4);
            check(first>0 && first==world.actors()[0].gazeY,"Duplicate changed blessing");
            return first;
        };
        auto early=blessing(808.);
        check(early!=blessing(812.),"Repeated identical surprise");
        hud.speed=5;
        grow["village"]=cues;
        sample(816.);
        grow.erase("village");
        sample(816.4);
        check(!world.actors()[0].lift && !world.actors()[1].lift,"Fast notice");
        hud.speed=1;
        grow["actors"]=J::array({J::array({"worker-1","olderMale","harvest",2.01,4,0,1.58,0}),
                                 J::array({"worker-2","youngFemale","harvest",2.05,4,0,1.58,0})});
        auto leaf=[&](double age){
            grow["village"]=J::array({J::array({"leaf",2,4,age,.55})});
            sample(821.+age);
        };
        leaf(.21);
        grow["actors"][0][3]=2.08;
        std::reverse(grow["actors"].begin(),grow["actors"].end());
        leaf(.31);
        check(world.actors()[0].smile<0 && world.actors()[1].smile>0,"Pick changed owner");
        grow["actors"][1][2]="idle";
        leaf(.35);
        check(world.actors()[0].smile<0,"Abandoned marker transferred");
        sample(822.);
        check(world.actors()[0].smile>0,"New pick kept the old face");
        grow.erase("village");
        grow["emotions"]={{"worker-1",{0,255,0,0}}};
        grow["actors"]=J::array({J::array({"worker-1","olderMale","idle",2,3,0,.2,0})});
        {
            wild::acting::ContactOwners owners;
            WorldActor first, second;
            first.id = "worker-first";
            second.id = "worker-second";
            first.model = second.model = "olderMale";
            first.clip = second.clip = "harvest";
            first.faceTraits = second.faceTraits = 1234567u;
            first.x = 0.f;
            second.x = 1.f;
            std::vector<WorldActor> people{first, second};
            wild::acting::contact(people, "leaf", 0.f, 0.f, .14f, 50., &owners);
            check(people[0].gazeY < 0.f && people[1].gazeY == 0.f, "First contact owner missing");
            people[0].clip = "idle";
            people[0].gazeY = people[1].gazeY = 0.f;
            wild::acting::contact(people, "leaf", 0.f, 0.f, .20f, 50., &owners);
            check(people[1].gazeY == 0.f, "Hash collision transferred contact to another worker");
        }
        double breathTime=890.;
        for(auto model:{"olderMale","olderFemale","youngMale","youngFemale"}){
            breathTime+=10.;
            grow["actors"][0][1]=model;
            grow["actors"][0][2]="idle";
            sample(breathTime);
            const float m=world.actors()[0].mouth;
            grow["actors"][0][2]="walk";
            grow["actors"][0][6]=.93;
            sample(breathTime);
            check(m==world.actors()[0].mouth,"Task reset breathing");
            bool eased=false;
            const auto seed=world.actors()[0].faceTraits;
            const double period=3.2+2.1*(seed&255)/255.;
            const double start=breathTime+period-std::fmod(breathTime+period*(seed>>8)/16777216.,period);
            for(int i=1;i<=13;++i){
                const double t=start+i*.02;
                grow["emotions"]["worker-1"][1]=0;
                sample(t);
                const float open=world.actors()[0].blink;
                grow["emotions"]["worker-1"][1]=255;
                sample(t);
                const float tired=world.actors()[0].blink;
                check((open>0)==(tired>0) && tired>=open && tired<=1,"Fatigue changed blink window");
                eased|=tired>open+.05f;
            }
            check(eased,"Missing tired reopening");
        }
        grow.erase("emotions");
        double clock=1000.;
        for(auto model:{"olderMale","olderFemale","youngMale","youngFemale"}){
            for(auto dest:{"walk","run","idle"}){
                for(float travel:{0.f,.44f,1.f}){
                    clock+=1;
                    grow["actors"]=J::array({J::array({"worker-1",model,"getup",2,3,3.12,3.18,0})});
                    sample(clock);
                    auto &afterRow=grow["actors"][0];
                    afterRow[2]=dest;
                    afterRow[3]=2+.27*travel;afterRow[4]=3+.34*travel;
                    afterRow[5]=-3.12;
                    afterRow[7]=1;
                    partialStep(clock+.05,.18,0);
                    const auto &shown=world.actors()[0];
                    float diff=std::hypot(shown.x-float(2+.27*travel),shown.z-float(3+.34*travel));
                    check(diff<.00001f && shown.recoveryExit==1 && shown.clip==dest,
                          "GetUp replayed origin or changed the exit");
                    check(std::abs(std::remainder(shown.yaw-3.12f,6.2831853f))<.00001f,
                          "GetUp crossed the long arc");
                    world.interpolatePublished(frame,.025f);
                    check(std::hypot(world.actors()[0].x-float(2+.27*travel),world.actors()[0].z-float(3+.34*travel))<.00001f,
                          "GetUp slid back at midpoint");
                    world.interpolatePublished(frame,1.f);
                    check(std::abs(world.actors()[0].yaw+3.12f)<.00001f,"GetUp lost heading");
                }
            }
        }
        for (auto model:{"olderMale","olderFemale","youngMale","youngFemale"}) {
            for (auto clip:{"walk","run"}) {
                clock+=1;
                grow["actors"]=J::array({J::array({"worker-1",model,clip,2,3,0,.2,.5})});
                sample(clock);
                auto &exitRow=grow["actors"][0];
                exitRow[7]=1./3.;
                partialStep(clock+.04,.24,0);
                check(world.actors()[0].gaitSample==.5f,"Recovery jumped on publication");
                world.interpolatePublished(frame,.02f);
                const auto mid=world.actors()[0];
                check(std::abs(mid.gaitSample-5.f/12)<.00001f && mid.recoveryExit==1.f/3,
                      "Visual weight replaced authoritative recovery");
                exitRow[7]=1./6.;
                partialStep(clock+.08,.28,0);
                check(std::abs(world.actors()[0].gaitSample-mid.gaitSample)<.00001f,
                      "Early publication reset the recovery sample");
                world.interpolatePublished(frame,1);
                exitRow[7]=0;
                partialStep(clock+.12,.32,.02f);
                check(std::abs(world.actors()[0].gaitSample-1.f/12)<.00001f &&
                      !world.actors()[0].recoveryExit,"Lost the last recovery layer");
                world.interpolatePublished(frame,1);
                check(world.actors()[0].gaitSample<0,"Exit sample outlived recovery");
                exitRow[7]=1;
                partialStep(clock+.16,.36,.02f);
                check(world.actors()[0].gaitSample<0,"New recovery inherited an old layer");
                exitRow[7]=0;
                partialStep(clock+.20,.40,.02f);
                check(world.actors()[0].gaitSample<0,"Impossible exit rate entered the palette");
            }
        }
        grow["actors"]=J::array({J::array({"worker-1","youngMale","walk",2,3,0,2.83,.8})});
        sample(1100.);
        grow["actors"][0][7]=.6;
        check(std::abs(partialStep(1100.05,.03,.025f)-2.8675f)<.00001f &&
              world.actors()[0].recoveryExit==.6f,"Exit lost walking phase");
        check(std::abs(world.actors()[0].gaitSample-.7f)<.00001f,"Recovery skipped a layer at wrap");
        auto lastPose=world.actors()[0];
        lastPose.clip="getup";lastPose.recoveryExit=0;lastPose.time=3.18f;
        const auto landed=world.actors()[0];
        check(!wild::acting::landedWorker(lastPose,landed,0),"Replayed old exit");
        lastPose.motionId=7;
        check(!wild::acting::landedWorker(lastPose,landed,.05f),"Overrode physical owner");
        lastPose.motionId=0;lastPose.faceTraits^=1;
        check(!wild::acting::landedWorker(lastPose,landed,.05f),"Transferred exit between people");
        // The closest farmer is looking away from the caster. A second
        // neighbour can see the same spell, below her on the slope.
        grow["actors"]=J::array({J::array({"worker-1","olderMale","idle",2,3,3.14159265,.3,0}),
                                  J::array({"worker-2","youngFemale","idle",3,3,0,.2,0})});
        grow["gesture"]={{"kind","multiply"},{"at",1100.},
                         {"origin",{{"x",2},{"z",6},{"y",1}}},
                         {"contact",{{"x",2},{"z",3},{"y",2}}}};
        sample(1100.); sample(1100.7);
        check(!world.actors()[0].lift && world.actors()[1].lift < 0 && world.actors()[1].gazeY < 0,
              "Observer missed the visible caster below");
        grow["actors"][1][5]=3.14159265;
        grow["gesture"]["at"]=1104.;
        sample(1104.); sample(1104.7);
        check(!world.actors()[0].lift && !world.actors()[1].lift,"Backwards cast glance");
        grow["actors"][1][5]=0;
        grow["gesture"]["at"]=1106.5;
        sample(1106.5); sample(1107.2);
        check(world.actors()[1].lift < 0,"Unseen cast consumed the next glance");
        // A new task drops the exchange from the next publication.
        grow["gesture"]=nullptr;
        grow["actors"]=J::array({J::array({"worker-1","olderMale","idle",2,3,0,.3,0}),
                                  J::array({"worker-2","youngFemale","idle",3,3,0,.2,0})});
        for (int leave=0;leave<2;++leave) {
            const double start=1108.+leave;
            grow["actors"][0][2]=grow["actors"][1][2]="idle";
            grow["exchange"]={{"from","worker-1"},{"to","worker-2"},{"at",start}};
            sample(start+.70);
            const float gaze=world.actors()[1-leave].glance;
            const float outgoing=world.actors()[leave].glance;
            grow.erase("exchange");
            grow["actors"][leave][2]="walk";
            sample(start+.74);
            const float stay=world.actors()[1-leave].glance;
            if (std::abs(outgoing)>=.49f)
                check(outgoing*world.actors()[leave].step.farewell>0,"Lost the last look on departure");
            check(std::abs(gaze)>.1f && std::abs(stay-.896f*gaze)<.001f &&
                  !world.actors()[leave].glance,"Work cut the idle partner's glance");
            sample(start+.74);
            check(world.actors()[1-leave].glance==stay,"Duplicate sample advanced farewell");
            sample(start+.91);
            check(!world.actors()[1-leave].glance,"Farewell outlived the exchange");
        }
        // A third neighbour takes over without cutting the first pair.
        grow["gesture"]=nullptr;
        grow["actors"]=J::array({J::array({"worker-1","olderMale","idle",2,3,0,.2,0}),
                                 J::array({"worker-2","youngFemale","idle",4,3,0,.2,0}),
                                 J::array({"worker-3","olderFemale","idle",6,3,0,.2,0})});
        for (double lag : {0.,.235}) {
            const double start=1110.+20*lag;
            grow["exchange"]={{"from","worker-1"},{"to","worker-2"},{"at",start}};
            sample(start+.69);
            // VillageContacts removes exchange as soon as the repair is published.
            if (lag>0.) grow.erase("exchange");
            grow["village"]=J::array({J::array({"repair",6,4,lag,.65})});
            sample(start+.70);
            grow.erase("village");
            check(world.actors()[0].glance>.5f && !world.actors()[2].gazeY,"Third neighbour cut a greeting");
            sample(start+.78);
            check(std::abs(world.actors()[0].glance-.28f)<.005f && !world.actors()[2].lift,"Overlapping reactions");
            pausePair(start+.78);
            sample(start+1.1);
            check(!world.actors()[0].glance && !world.actors()[1].glance && world.actors()[2].gazeY<-.24f,
                  "Third neighbour missed the repair");
            sample(start+1.85);
            check(!world.actors()[0].glance && !world.actors()[2].gazeY,"Replayed handover");
        }
        // A publication can arrive mid-exchange. Only fade a pair that was actually shown.
        grow["exchange"]={{"from","worker-1"},{"to","worker-2"},{"at",1120.}};
        grow["village"]=J::array({J::array({"repair",2,4,0.,.65})});
        sample(1120.7);
        check(!world.actors()[0].glance && !world.actors()[1].glance,"Unseen reply appeared on repair");
        grow.erase("village");
        sample(1121.1);
        check(world.actors()[0].gazeY<-.24f,"Skipped reply blocked repair");
        for (bool reverse : {false,true}) {
            const double at=reverse ? 1130. : 1125.;
            grow["exchange"]={{"from","worker-1"},{"to","worker-2"},{"at",at}};
            sample(at+.65);
            check(world.actors()[0].glance>.5f,"Missing conversation before pause");
            hud.paused=true;
            grow["exchange"]["from"]=reverse ? "worker-2" : "worker-1";
            grow["exchange"]["to"]=reverse ? "worker-1" : "worker-3";
            sample(at+.65);
            check(!world.actors()[0].glance && !world.actors()[1].glance && !world.actors()[2].glance,
                  "Paused exchange transferred to another pair");
            hud.paused=false;
        }

        // A remote repair also removes the producer's exchange. Ease back
        // without looking at it or blocking a visible notice that follows.
        grow["exchange"]={{"from","worker-1"},{"to","worker-2"},{"at",1140.}};
        sample(1140.68);
        grow.erase("exchange");
        grow["village"]=J::array({J::array({"repair",40,40,0.,.75})});
        sample(1140.70);
        check(world.actors()[0].glance>.5f && !world.actors()[2].lift,"Remote notice cut greeting");
        sample(1140.78);
        check(std::abs(world.actors()[0].glance-.28f)<.005f,"Distant marker restarted greeting");
        pausePair(1140.78);
        grow["village"]=J::array({J::array({"repair",6,4,0.,.75})});
        sample(1140.82);
        check(world.actors()[0].glance<.10f && !world.actors()[2].lift,"New notice restarted release");
        grow.erase("village");
        sample(1140.90);
        check(!world.actors()[0].glance && !world.actors()[1].glance,"Remote release lingered");
        sample(1141.22);
        check(world.actors()[2].gazeY<-.24f,"Distant notice consumed cooldown");

        // The producer drops the exchange when a summon appears.
        for (int target : {2,6}) {
            const double start=1150.+target;
            grow["exchange"]={{"from","worker-1"},{"to","worker-2"},{"at",start}};
            sample(start+.68);
            grow.erase("exchange");
            grow["gesture"]={{"kind","multiply"},{"at",start+.7},
                             {"origin",{{"x",target},{"z",6},{"y",1}}},
                             {"contact",{{"x",target},{"z",3},{"y",2}}}};
            sample(start+.70);
            check(world.actors()[0].glance>.5f,"Summon cut a greeting");
            sample(start+.78);
            check(std::abs(world.actors()[0].glance-.28f)<.005f && !world.actors()[2].gazeY,
                  "Summon interrupted the handover");
            pausePair(start+.78);
            sample(start+1.18);
            check(!world.actors()[1].glance && world.actors()[target==2?0:2].gazeY<0,
                  "Observer missed summon after greeting");
            grow["gesture"]=nullptr;
        }

        // Accessibility changes the amplitude, never who can see the summon.
        prefs.reduced=true;
        controls.open(frame,game,prefs);
        grow.erase("exchange");
        grow.erase("village");
        grow["gesture"]={{"kind","multiply"},{"at",1300.},
                         {"origin",{{"x",2},{"z",6},{"y",1}}},
                         {"contact",{{"x",2},{"z",3},{"y",2}}}};
        grow["actors"]=J::array({J::array({"worker-1","olderMale","idle",2,3,3.14159265,.3,0}),
                                  J::array({"worker-2","youngFemale","idle",3,3,3.14159265,.2,0})});
        auto still=[](const WorldActor &p) {
            return !p.glance && !p.lift && !p.torsoTurn && !p.torsoTilt;
        };
        auto unseen=[&](const WorldActor &p) { return still(p) && !p.gazeX && !p.gazeY; };
        {
            const auto priorActors=grow["actors"], priorGesture=grow["gesture"];
            grow["gesture"]=nullptr;
            double at=1180.;
            for (const char *name: {"olderMale","youngFemale","youngMale","olderFemale"}) {
                grow["actors"]=J::array({J::array({"worker-1",name,"idle",2,3,0,.2,0})});
                for (const char *kind: {"repair","arrival","bless"}) {
                    const bool repair=std::string_view(kind)=="repair";
                    grow["village"]=J::array({J::array({kind,4,5,0,.65})});
                    sample(at);
                    grow.erase("village");
                    sample(at+.4);
                    const auto focused=world.actors()[0];
                    check(still(focused) && focused.gazeX>0 &&
                          (repair ? focused.gazeY<-.3f : focused.gazeY>0),
                          "Reduced local observer missed target");
                    hud.paused=true;
                    sample(at+.4);
                    check(still(world.actors()[0]) && world.actors()[0].gazeY==focused.gazeY &&
                          world.actors()[0].gazeX==focused.gazeX,"Paused local gaze drifted");
                    hud.paused=false;
                    sample(at+.52);
                    check(still(world.actors()[0]),"Reduced observer moved shoulders");
                    sample(at+.83);
                    check(still(world.actors()[0]) && !world.actors()[0].smile,"Reduced approval gesture");
                    sample(at+1.11);
                    check(unseen(world.actors()[0]),"Reduced local gaze lingered");
                    at+=5.;
                }
            }
            hud.speed=5;
            grow["village"]=J::array({J::array({"repair",4,5,0,.65})});
            sample(at);grow.erase("village");sample(at+.4);
            check(unseen(world.actors()[0]),"Fast local gaze");
            hud.speed=1;
            grow["actors"]=J::array({J::array({"worker-1","youngMale","idle",2,3,.8,.2,0}),
                                      J::array({"worker-2","youngFemale","idle",4,3,-.8,.2,0})});
            grow["rests"]={{"worker-1",J::array({.08,.04})},{"worker-2",J::array({-.08,-.04})}};
            grow["exchange"]={{"from","worker-1"},{"to","worker-2"},{"at",1260.},{"affinity",.92}};
            sample(1260.);sample(1261.);
            const auto &pair=world.actors();
            check(still(pair[0]) && still(pair[1]) && !pair[0].restTurn && !pair[1].restTilt &&
                  pair[0].gazeY<-.1f && pair[1].gazeY>.1f && pair[0].gazeX>.9f && pair[1].gazeX<-.9f,
                  "Reduced pair nodded or looked past partner");
            grow.erase("exchange");grow.erase("rests");
            grow["actors"]=priorActors;grow["gesture"]=priorGesture;
        }
        sample(1300.); sample(1300.7);
        check(unseen(world.actors()[0]) && unseen(world.actors()[1]),"Reduced backwards glance");
        grow["actors"][1][5]=0;
        grow["gesture"]["at"]=1302.;
        sample(1302.); sample(1302.7);
        const auto observer=world.actors()[1];
        check(unseen(world.actors()[0]) && still(observer) && observer.gazeY<0 &&
              observer.gazeX<-.8f,"Reduced observer missed visible summon");
        hud.paused=true;
        sample(1302.7);
        check(still(world.actors()[1]) && world.actors()[1].gazeX==observer.gazeX &&
              world.actors()[1].gazeY==observer.gazeY,"Paused observer changed target");
        hud.paused=false;
        hud.speed=5;
        grow["gesture"]["at"]=1306.;
        sample(1306.); sample(1306.7);
        check(unseen(world.actors()[0]) && unseen(world.actors()[1]),"Fast summon glance");
        hud.speed=1;
        prefs.reduced=false;
        controls.open(frame,game,prefs);

        // A field ticket may draw one nearby gaze, never a new activity.
        {
            const auto prior = grow;
            grow["gesture"]=nullptr;
            grow["actors"]=J::array({
                J::array({"worker-1","youngMale","idle",2,3,0,.2,0}),
                J::array({"worker-2","youngFemale","idle",2,2,0,.2,0}),
                J::array({"worker-3","olderMale","idle",2,4,3.14159265,.2,0})});
            auto &d=grow["defense"];
            d["fieldGestures"]=true;
            d["crops"]=J::array({J::array({"plant-1",2,5,.55,true})});
            auto ticket=[&](const char *kind,int left=7000000){
                d["microevent"]={{"id","micro:1"},{"type",kind},{"remainingMicros",left},{"targetId","plant-1"}};
            };
            ticket("butterflies");
            sample(1310.); sample(1310.10);
            check(still(world.actors()[0]) && world.actors()[0].gazeY<-.5f,"Field eyes must lead");
            sample(1310.32); sample(1310.52);
            const auto p=world.actors()[0];
            check(p.lift<-.03f && p.lift>-.1f && unseen(world.actors()[1]) && unseen(world.actors()[2]),
                  "Butterfly witness or height");
            hud.paused=true; sample(1310.52);
            check(p.lift==world.actors()[0].lift && p.gazeY==world.actors()[0].gazeY,"Paused butterfly drift");
            hud.paused=false;
            grow["actors"][0][2]="walk"; sample(1310.56);
            check(unseen(world.actors()[1]),"Field witness transferred to neighbour");
            grow["actors"][0][2]="idle"; sample(1310.68);
            check(unseen(world.actors()[0]),"Resumed interrupted field gaze");
            ticket("locusts");
            sample(1312.); sample(1312.18); sample(1312.36); sample(1312.52);
            check(world.actors()[0].lift<-.15f,"Swarm should hold attention low");
            grow["gesture"]=prior["gesture"]; grow["gesture"]["at"]=1312.56;
            sample(1312.56);
            check(world.actors()[0].lift>=0,"Stale gaze during spell");
            grow["gesture"]=nullptr;
            grow["actors"][0][2]="alert";
            ticket("locusts"); sample(1314.); sample(1314.36);
            check(still(world.actors()[0]) && world.actors()[0].gazeY<-.6f,"Alert eyes compensated for a missing neck turn");
            grow["actors"][0][2]="idle";
            ticket("locusts",4700000); sample(1315.); sample(1315.3);
            check(unseen(world.actors()[0]),"Late field restore restarted");
            ticket("butterflies");
            hud.speed=5; sample(1317.); sample(1317.4);
            check(unseen(world.actors()[0]),"Fast field gaze");
            hud.speed=1; prefs.reduced=true; controls.open(frame,game,prefs);
            sample(1319.); sample(1319.4);
            check(unseen(world.actors()[0]),"Reduced field gaze");
            prefs.reduced=false; controls.open(frame,game,prefs);
            auto granted=[&](const char *id,const char *kind,int total,int left){
                ticket(kind,left);
                d["microevent"]["durationMicros"]=total;
                d["microevent"]["id"]=id;
                d["microevent"]["status"]="active";
            };
            granted("field:1","butterflies",13000000,12900000);
            sample(1321.);sample(1321.22);sample(1321.42);
            check(world.actors()[0].lift<-.03f && world.actors()[0].lift>-.1f,"First longer butterfly offer");
            sample(1322.60);sample(1322.94);
            check(unseen(world.actors()[0]),"Repeated ticket replayed field gaze");
            granted("field:2","locusts",12000000,6990000);
            sample(1324.);sample(1324.35);
            check(unseen(world.actors()[0]),"Seven seconds left restarted a longer ticket");
            granted("field:3","locusts",15000000,14799999);
            sample(1325.);sample(1325.3);
            check(unseen(world.actors()[0]),"Restored outside first 200ms");
            granted("field:4","locusts",15000000,14800000);
            sample(1326.);sample(1326.32);
            check(world.actors()[0].lift<-.15f,"Initial age or swarm duration ignored");
            grow=prior;
        }

        // Loading another campaign with the same worker ids and an earlier
        // clock must not inherit the previous observer or the refractory time.
        check(pub.close(2) && pub.begin(3),"New campaign with a summon");
        grow["actors"][0][5]=0;
        grow["actors"][1][5]=3.14159265;
        grow["gesture"]["at"]=1303.;
        for (int n=0;n<2;++n) {
            grow["elapsed"]=1303.+n*.7;
            check(pub.publish(3,n+1,grow.dump()) &&
                  world.projectPublished(game,frame,controls,pub,pub.read(3),3),"Reload summon");
            world.interpolatePublished(frame,1);
        }
        check(world.actors()[0].lift<0 && unseen(world.actors()[1]),"Stale observer after reload");
        world.shutdown();
        SDL_Quit();
        std::cout << "PASS: skipped, duplicate and session views without effects\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
