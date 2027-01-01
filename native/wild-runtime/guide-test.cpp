#define WILD_HUD_TEST 1
#include "world-controls.h"
#include "world-instances.h"
#include "world-reveal.h"
#include "tutorial-panel.h"
#include <cmath>
#include <iostream>
#include <limits>
float WorldFrame::heightAt(float x, float z) const { return .03f * x + .01f * z; }
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::cerr << "FAIL " << #x << " line " << __LINE__ << '\n';                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (false)
static void key(WorldControls &c, SDL_Keycode k) {
    SDL_Event e{};
    e.type = SDL_EVENT_KEY_DOWN;
    e.key.key = k;
    c.event(e);
}
int main() {
    for (auto size : {std::pair<int, int>{1280, 720}, {740, 360}, {390, 844}}) {
        WorldFrame frame;
        Campaign campaign;
        Preferences pref;
        WorldControls c;
        c.resize(size.first, size.second);
        c.open(frame, campaign, pref);
        c.live.available = true;
        c.live.active = true;
        c.live.canCenter = true;
        CHECK(c.guideTool().empty());
        CHECK(!c.guideProjection(0, 0, c.camera));
        key(c, SDLK_B);
        CHECK(c.guideTool() == "center");
        WorldCamera cam{};
        cam.x = cam.y = cam.z = 0;
        cam.yaw = 0;
        cam.pitch = .72f;
        cam.distance = 25;
        auto center = c.guideProjection(0, 0, cam);
        CHECK(center);
        CHECK(std::abs(center->x - size.first * .5f) < .01f);
        CHECK(std::abs(center->y - size.second * .5f) < .01f);
        auto right = c.guideProjection(1, 0, cam);
        CHECK(right && right->x > center->x);
        auto zoom = cam;
        zoom.distance = 38;
        zoom.pitch = 1.08f;
        auto intro = c.guideProjection(1, 0, zoom);
        CHECK(intro && intro->x > center->x && intro->x < right->x);
        auto turn = cam;
        turn.yaw = 1.57079632679f;
        auto turnRight = c.guideProjection(0, -1, turn);
        CHECK(turnRight && turnRight->x > center->x);
        CHECK(!c.guideProjection(0, 100, cam));
        CHECK(!c.guideProjection(10000, 0, cam));
        CHECK(!c.guideProjection(std::numeric_limits<float>::quiet_NaN(), 0, cam));
        for (int tool : {1,2}) {
            wild::render::GuideTravel arc;
            const int w=size.first, h=size.second;
            const wild::HudActions hud(w,h,false);
            const TutorialLayout layout{{0.f,float(h-100),100,100},true,tool};
            auto at = arc.menu(layout,hud,w,h,0);
            CHECK(at.x==0 && at.y==h-100 && !arc.menuPose.reach);
            for (int step=1;step<=20;++step) {
                at=arc.menu(layout,hud,w,h,.1f);
                CHECK(at.x>=0 && at.y>=0 && at.x+at.w<=w+.01f && at.y+at.h<=h+.01f);
                if (step==7) CHECK(arc.menuPose.yaw>2 && at.w<90 && !arc.menuPose.reach);
            }
            const auto target=hud.rect(hud.guidedAction(tool));
            CHECK(at.x+at.w*.78f>=target.x-.1f && std::abs(at.y+at.h*.54f-target.y-target.h*.5f)<.1f);
            CHECK(arc.menuPose.reach==1 && arc.menuPose.yaw==0 && !arc.sequence);
            std::optional<wild::GuideFlight> terrain;
            for (int i=0;i<5;++i) arc.presence.draw(1,at,terrain,arc.menuPose,false,false,w,h,.1f);
            const auto held=arc.menu(TutorialLayout{{},false},hud,w,h,.1f,tool);
            CHECK(std::abs(held.x-at.x)<.001f && arc.menuPose.reach==1);
            struct Site { float x,y,z; std::uint64_t sequence; };
            const std::optional<Site> site{{0,0,0,1}};
            const wild::render::GuideDisplay display{w,h,false,false,false,true};
            auto direct=arc;
            CHECK(direct.prepare(site,display,.01f,false,true));
            CHECK(!direct.fromMenu && direct.age>=.9f);
            CHECK(arc.prepare(site,display,.01f,false));
            CHECK(arc.fromMenu && arc.age<.01f);
            const auto launch=arc.launch.portrait<TutorialPanelRect>(w,h);
            CHECK(std::abs(launch.x-at.x)<.001f && std::abs(launch.y-at.y)<.001f);
            CHECK(arc.menu(TutorialLayout{{},false},hud,w,h,.1f).w==0 && !arc.menuPose.reach);
            arc.update(0,false,0,true);
            CHECK(arc.menu(layout,hud,w,h,0).x==at.x && arc.menuPose.reach==1);
        }
        wild::render::GuideTravel travel;
        CHECK(travel.update(7, false, .5f) && travel.age == .06f);
        CHECK(!travel.update(7, true, .05f) && travel.age == .06f);
        CHECK(!travel.update(7, false, .06f) && travel.age == .12f);
        CHECK(travel.update(8, false, 0) && travel.age == 0);
        struct Target { float x, y, z; };
        struct Origin { float x, y, w, h; };
        const auto launch = [&] {
            return travel.pose(Target{4, 0, 2}, cam, size.first, size.second, Origin{0, 0, 88, 88},
                               [](float, float) { return 0.f; });
        };
        travel = {};
        for (int i = 0; i < 642; ++i) travel.update(0, false, .01f);
        const float portrait = travel.seconds();
        CHECK(std::abs(portrait - 6.42f) < .001f);
        CHECK(travel.update(9, false, 0) && launch().time == portrait && launch().weight == 0);
        CHECK(!travel.update(9, true, .05f) && travel.age == 0 && travel.seconds() > portrait);
        CHECK(!travel.update(9, false, .05f) && launch().time == travel.seconds());
        CHECK(travel.update(10, false, 0) && launch().time > portrait && travel.age == 0);
        CHECK(!travel.update(0, true, .05f, true) && travel.seconds() == 0);
        CHECK(travel.update(11, false, .01f, true) && launch().time == 0 && launch().weight == 1);
        // A resize can republish the same site after reduced motion is disabled.
        const auto settled = launch();
        CHECK(!travel.update(11, false, .04f, false));
        const auto retained = launch();
        CHECK(retained.weight == 1 && retained.time == 0 && retained.tilt == 0 &&
              retained.x == settled.x && retained.y == settled.y && retained.z == settled.z &&
              retained.scale == settled.scale && retained.viewerLift == settled.viewerLift);
        CHECK(!travel.update(11, true, .04f, false) && !travel.update(11, false, 0, false));
        CHECK(launch().weight == 1 && launch().time == 0);
        CHECK(travel.update(12, false, .01f, false) && launch().weight == 0 && launch().time > portrait);
        CHECK(!travel.update(12, false, .01f, true) && launch().weight == 1);
        CHECK(!travel.update(12, false, .01f, false) && launch().weight == 1);
        CHECK(!travel.update(0, false, 0) && travel.seconds() > portrait);
        auto focused = cam;
        wild::render::focusCamera(focused, 0, 0, 4, 2, wild::render::focusDuration / 2);
        CHECK(focused.x == 2 && focused.z == 1);
        // One target can be suspended by several independent HUD conditions.
        // None of them should restart focus or leave a stale actor/marker.
        struct Point { float x, y, z; std::uint64_t sequence; };
        std::optional<Point> goal{{4, 0, 2, 12}};
        wild::render::GuideTravel session;
        wild::render::GuideDisplay display{size.first, size.second, false, false, false, true};
        auto cue = session.prepare(goal, display, .03f, false);
        CHECK(cue && cue->started);
        const auto trip = [&] {
            return session.flight(cue, cam, Origin{0, 0, 88, 88}, [](float, float) { return 0.f; });
        };
        CHECK(trip() && trip()->time == session.seconds());
        for (int i = 0; i < 6; ++i) {
            auto blocked = display;
            if (i == 0) blocked.revealing = true;
            if (i == 1) blocked.modal = true;
            if (i == 2) blocked.casting = true;
            if (i == 3) blocked.toolActive = false;
            if (i == 4) blocked.width = 319;
            if (i == 5) blocked.height = 239;
            cue = session.prepare(goal, blocked, .5f, false);
            CHECK(!trip() && session.age == .03f);
            cue = session.prepare(goal, display, 0, false);
            CHECK(cue && !cue->started && trip());
        }
        goal->sequence++;
        display.modal = true;
        CHECK(!session.prepare(goal, display, 0, false));
        display.modal = false;
        cue = session.prepare(goal, display, 0, true);
        CHECK(cue && cue->started && trip()->weight == 1 && trip()->time == 0);
        goal.reset();
        cue = session.prepare(goal, display, 0, false);
        CHECK(!trip() && !session.sequence);

        // A camera reconstructed each draw follows the same path as a persistent one.
        wild::render::CameraFocus move;
        WorldCamera fixed{};
        move.start(fixed, 4, 2, false);
        for (int i = 0; i < 3; ++i) {
            fixed.x = 100;
            move.advance(fixed, .1f);
        }
        CHECK(move.moving() && fixed.x == 2 && fixed.z == 1);
        fixed.x = 100;
        move.advance(fixed, std::numeric_limits<float>::quiet_NaN());
        CHECK(fixed.x == 2 && fixed.z == 1);
        move.cancel();
        CHECK(!move.moving());
        move.start(fixed, 7, 3, true);
        move.advance(fixed, 0);
        CHECK(!move.moving() && fixed.x == 7 && fixed.z == 3);
        // Reveal and modal transitions must not reassert the camera after a drag.
        WorldReveal reveal;
        reveal.start(false);
        session = {};
        goal = Point{4, 0, 2, 20};
        display.revealing = reveal.moving();
        CHECK(!session.prepare(goal, display, .03f, false));
        CHECK(!session.sequence && session.age == 0);
        reveal.finish();
        display.revealing = reveal.moving();
        cue = session.prepare(goal, display, .04f, false);
        CHECK(cue && cue->started);
        fixed = cam;
        move.start(fixed, cue->x, cue->z, false);
        move.advance(fixed, .04f);
        CHECK(fixed.x > 0 && fixed.x < 4);
        move.cancel();
        fixed.x = -3;
        display.modal = true;
        CHECK(!session.prepare(goal, display, .06f, false));
        display.modal = false;
        cue = session.prepare(goal, display, .04f, false);
        CHECK(cue && !cue->started && !move.moving());
        const auto finalView = worldRevealCamera(fixed, reveal.progress());
        const auto manual = session.flight(cue, finalView, Origin{0, 0, 88, 88},
                                           [](float, float) { return 0.f; });
        CHECK(manual && finalView.x == -3 && manual->targetX == 4 && manual->time == session.seconds());
        ++goal->sequence;
        cue = session.prepare(goal, display, .04f, true);
        CHECK(cue && cue->started && session.reduced);
        move.start(fixed, cue->x, cue->z, session.reduced);
        move.advance(fixed, 0);
        CHECK(fixed.x == 4 && fixed.z == 2 && !move.moving());
        wild::GuideFlight flight{};
        std::vector<WorldEffect> marks;
        travel.marker(marks, flight, cam, size.first, size.second, 0);
        CHECK(marks.size() == 1 && marks[0].kind == "tutorial" && marks[0].age == 0);
        std::vector<WorldEffect> scratch, confirmed{{"growth"}};
        auto compose = [&](const WorldControls *controls, const wild::GuideFlight *trip)
                -> const std::vector<WorldEffect> & {
            return wild::render::composeEffects(scratch, confirmed, controls, travel, trip, cam,
                size.first, size.second, [](float, float) { return 0.f; });
        };
        c.camera = cam;
        const auto &effects = compose(&c, &flight);
        CHECK(effects.size() == 3 && effects[0].kind == "aim" && effects[1].kind == "growth" &&
              effects[2].kind == "tutorial");
        CHECK(&compose(nullptr, nullptr) == &confirmed && scratch.empty());
        confirmed.resize(WorldEffect::limit, confirmed.front());
        CHECK(compose(&c, &flight).size() == WorldEffect::limit &&
              scratch.front().kind == "aim" && scratch.back().kind == "growth");
        // Aiming takes the last slot. The displaced wave must stop affecting
        // resident crops and return on the next frame without a new publication.
        confirmed.assign(WorldEffect::limit, WorldEffect{"shield"});
        confirmed.back() = {"growth", 0, 0, 0, 2, .755f, 2};
        const auto pulse = [&](const WorldControls *controls) {
            return wild::render::CropPulses(compose(controls, nullptr)).tag(0, 0);
        };
        CHECK(pulse(nullptr) < -.99f && pulse(&c) == 0 && pulse(nullptr) < -.99f);
        CHECK(confirmed.back().kind == "growth" && scratch.empty());
        flight.targetZ = 100;
        confirmed.clear();
        CHECK(compose(nullptr, &flight).empty());
        travel.marker(marks, flight, cam, size.first, size.second, 0);
        CHECK(marks.size() == 1);
        CHECK(!travel.update(0, true, 0) && travel.update(8, false, 0));
        key(c, SDLK_C);
        CHECK(c.bloqueaReloj());
        CHECK(!c.guideProjection(0, 0, cam));
        key(c, SDLK_TAB);
        key(c, SDLK_RETURN);
        CHECK(c.guideTool() == "plant");
        CHECK(c.guideProjection(0, 0, cam));
        key(c, SDLK_ESCAPE);
        CHECK(c.guideTool().empty());
        CHECK(!c.guideProjection(0, 0, cam));
        key(c, SDLK_B);
        CHECK(c.guideTool() == "center");
        key(c, SDLK_N);
        CHECK(c.guideTool().empty());
        CHECK(c.action == "recommended");
    }
    std::cout << "guide tool and projection checks passed\n";
    return 0;
}
