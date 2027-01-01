#include "guide-flight.h"
#include "world-camera.h"
#include "world-camera-motion.h"
#include "world-guide.h"
#ifdef NDEBUG
#undef NDEBUG
#endif
#include <cassert>
#include <cmath>
struct Camera {
    float x, y, z, distance, pitch, yaw;
};
struct Rect {
    float x, y, w, h;
};
static bool near(float a, float b) { return std::abs(a - b) < 0.0001f; }
int main() {
    Camera c{0, 0, 0, 38, 0, 0};
    Rect p{600, 100, 200, 200};
    auto height = [](float, float) { return 6.f; };
    auto a = wild::guideFlight(0, 2, 0, c, 1280, 720, p, 0, 7, false, height);
    assert(near(a.weight, 0) && near(a.time, 7) && near(a.targetY, 2));
    auto b = wild::guideFlight(0, 2, 0, c, 1280, 720, p, 1, 7, false, height);
    assert(near(b.x, -2.55f) && near(b.y, 8.54f) && near(b.z, 0) && near(b.scale, 4.08f) &&
           near(b.weight, 1));
    struct Aim {float x, y, z;};
    const auto aim = wild::guideAim<Aim>(b);
    assert(near(b.x + b.scale * (aim.x * std::cos(b.yaw) + aim.z * std::sin(b.yaw)), b.targetX));
    assert(near(b.y + b.scale * aim.y, b.targetY));
    assert(near(b.z + b.scale * (aim.z * std::cos(b.yaw) - aim.x * std::sin(b.yaw)), b.targetZ));
    auto r = wild::guideFlight(0, 2, 0, c, 1280, 720, p, 0, 7, true, height);
    assert(near(r.x, b.x) && near(r.y, b.y) && near(r.z, b.z) && near(r.time, 0) && near(r.weight, 1));
    auto m = wild::guideFlight(0, 2, 0, c, 1280, 720, p, .425f, 7, false, height);
    assert(m.y > (a.y + b.y) * .5f && m.weight > 0 && m.weight < 1);
    const auto away=wild::guideFlight(0,2,0,c,1280,720,p,.36f,7,false,height);
    assert(std::abs(away.yaw)>2.f && std::abs(b.yaw)<.2f);
    wild::render::GuidePresence presence;
    wild::GuideMenuPose hand;
    std::optional<wild::GuideFlight> field;
    Rect box=p;
    presence.draw(1,box,field,hand,false,false,1280,720,.05f);
    assert(hand.magic>.16f && hand.magic<.56f);
    for (int i=0;i<5;++i) presence.draw(1,box,field,hand,false,false,1280,720,.1f);
    assert(hand.magic==1);
    field=b;
    box={};
    presence.draw(0,box,field,hand,true,false,1280,720,.05f);
    assert(field && hand.magic==1 && !box.w);
    field.reset();
    presence.draw(0,box,field,hand,false,false,1280,720,.05f);
    assert(field && hand.magic>1.5f);
    field.reset();
    presence.draw(0,box,field,hand,false,true,1280,720,.05f);
    assert(!field && !box.w);
    // At close zoom a world-sized guide used to cross the top of the
    // image halfway through the arc even when the target was centred.
    auto flat = [](float, float) { return 0.f; };
    for (int w : {640, 390}) {
        const int h = w == 640 ? 360 : 844;
        const Rect origin{12, float(h-146), 138, 138};
        for (float distance : {4.f, 8.5f, 25.f, 38.f}) {
            for (float pitch : {.43f, .72f, 1.28f}) {
                Camera cam{1, 0, 2, distance, pitch, .5f};
                wild::WorldScene scene{};
                float vp[16];
                assert(wild::worldView(cam.x, cam.y, cam.z, cam.yaw, pitch, distance, w, h, scene, vp));
                for (int tick = 0; tick <= 100; ++tick) {
                    const auto f = wild::guideFlight(1, 0, 2, cam, w, h, origin, tick*.01f, 7, false, flat);
                    auto axis = [&](int row) {
                        return vp[row]*f.x + vp[row+4]*f.y + vp[row+8]*f.z + vp[row+12];
                    };
                    assert(f.scale > 0 && axis(3) > .1f && std::isfinite(f.tilt));
                    if (!tick) assert(near(f.tilt, pitch) && near(f.yaw, cam.yaw));
                    if (tick >= 30) assert(f.tilt == 0);
                    const float halfHeight = axis(3)*std::tan(wild::worldHalfFov);
                    assert(std::abs(axis(1)) + .55f*f.scale/std::tan(wild::worldHalfFov) <= axis(3));
                    assert(std::abs(axis(0)) + .48f*f.scale*axis(3)*h/(w*halfHeight) <= axis(3));
                    if (tick == 100 && w == 640 && distance >= 25) assert(near(f.scale,4.08f));
                    if (tick == 100) {
                        const auto local = wild::guideAim<Aim>(f);
                        assert(near(local.y*f.scale+f.y, 0));
                        assert(near(f.x+f.scale*(local.x*std::cos(f.yaw)+local.z*std::sin(f.yaw)),1));
                    }
                }
            }
        }
    }
    // Real portrait origins. At 8.5 the offset from ES_15 takes the
    // uncorrected guide off screen. At 4 the marker can also be lost.
    for (float distance : {4.f, 8.5f, 38.f})
        for (float pitch : {.101f, .25f, 1.48f})
            for (bool portrait : {false,true}) {
                const int w = portrait ? 390 : 1920, h = portrait ? 844 : 1080;
                const Rect origin = portrait ? Rect{6,637.2f,93.6f,93.6f} : Rect{386,873,204,204};
                const float offset = .9f*38*std::tan(wild::worldHalfFov)*1920/1080;
                WorldCamera cam{offset,0,-6.84f,0,pitch,distance};
                wild::render::CameraFocus focus;
                wild::render::GuideTravel travel;
                focus.start(cam,0,0,false,true);
                const Aim goal{0,0,0};
                std::optional<wild::render::GuideTravel::Cue> cue = {{true,0,0,0,w,h}};
                for (int tick=0; tick<=60; ++tick) {
                    const float dt = tick ? 1.f/60 : 0;
                    travel.update(1,false,dt);
                    if (focus.moving()) focus.advance(cam,dt);
                    assert(wild::liftCamera(cam,flat));
                    const auto f = *travel.flight(cue,cam,origin,flat,&focus);
                    assert(f.targetX==goal.x && f.targetY==goal.y && f.targetZ==goal.z);
                    wild::WorldScene scene{};
                    float vp[16], x, y;
                    assert(wild::worldView(cam.x,cam.y,cam.z,cam.yaw,cam.pitch,distance,w,h,scene,vp));
                    assert(wild::worldNdc(vp,f.x,f.y,f.z,x,y));
                    const float depth = vp[3]*f.x + vp[7]*f.y + vp[11]*f.z + vp[15];
                    const float factor = f.scale/(depth*std::tan(wild::worldHalfFov));
                    assert(std::abs(x)+.48f*factor*h/w <= 1 && std::abs(y)+.55f*factor <= 1);
                    if (tick==60) {
                        assert(wild::render::projectGuide(0,0,0,cam,w,h));
                        const auto end = *travel.flight(cue,cam,origin,flat);
                        assert(f.x==end.x && f.y==end.y && f.z==end.z && f.scale==end.scale);
                    }
                }
                focus.start(cam,0,0,false,true);
                focus.cancel();
                travel.age = .35f;
                cam.x = 2;
                const auto manual = *travel.flight(cue,cam,origin,flat);
                const auto cancelled = *travel.flight(cue,cam,origin,flat,&focus);
                assert(manual.x==cancelled.x && manual.y==cancelled.y && manual.z==cancelled.z);
            }
    // Tiny wheel delta during a 12 m lateral pan. SDL cancels the focus,
    // web omits it. Neither should teleport the guide to the real marker.
    for (bool web : {false,true})
        for (float distance : {8.5f,25.f}) {
            WorldCamera cam{12,0,0,0,.72f,distance};
            const Rect origin{8.8f,457.8f,172.8f,172.8f};
            wild::render::CameraFocus focus;
            wild::render::GuideTravel travel;
            focus.start(cam,0,0,false,true);
            std::optional<wild::render::GuideTravel::Cue> cue = {{true,0,0,0,1280,720}};
            for (int i=0; i<3; ++i) focus.advance(cam,.1f);
            for (int i=0; i<6; ++i) travel.update(1,false,.05f);
            const auto prior = *travel.flight(cue,cam,origin,flat,&focus);
            const auto a = wild::render::projectGuide(prior.x,prior.y,prior.z,cam,1280,720);
            focus.cancel();
            cam.distance *= 1.0012f;
            travel.update(1,false,1.f/60);
            const auto next = *travel.flight(cue,cam,origin,flat,web ? nullptr : &focus);
            const auto b = wild::render::projectGuide(next.x,next.y,next.z,cam,1280,720);
            assert(a && b && std::abs(a->x-b->x)<25 && next.targetX==0 && next.targetZ==0);
            auto interrupted = travel;
            interrupted.update(2,false,.05f);
            const auto fresh = *interrupted.flight(cue,cam,origin,flat);
            assert(fresh.x==interrupted.pose(*cue,cam,1280,720,origin,flat).x);
            interrupted = travel;
            interrupted.update(1,false,.05f,true);
            assert(interrupted.flight(cue,cam,origin,flat)->weight==1);
            for (int i=0; i<11; ++i) travel.update(1,false,.05f);
            const auto end = *travel.flight(cue,cam,origin,flat);
            const auto ref = travel.pose(*cue,cam,1280,720,origin,flat);
            assert(end.x==ref.x && end.y==ref.y && end.z==ref.z && end.scale==ref.scale);
        }
    // Site behind the placement hint at medium zoom. Keep the eye visible
    // through the rise, including a direct cut for reduced motion.
    for (float distance : {8.5f,14.f,16.f,25.f}) for (bool reduced : {false,true}) {
        WorldCamera cam{0,.18f,0,0,.759f,distance};
        const Rect origin{8,496,204,204};
        const wild::GuideInset hud{.405f,.384f};
        for (int tick=0; tick<=100; ++tick) {
            const auto pose = wild::guideFlight(0,.025f,0,cam,1280,720,origin,tick*.01f,0,reduced,flat,1,hud);
            assert(near(pose.targetY,.025f));
            const auto eye = wild::render::projectGuide(pose.x,pose.y+.28f*pose.scale,pose.z,cam,1280,720);
            assert(eye && (eye->x>1280*hud.right || eye->y>720*hud.bottom));
            if (tick==100 || reduced) {
                const auto edge = wild::render::projectGuide(pose.x-.16f*pose.scale,pose.y+.39f*pose.scale,pose.z,cam,1280,720);
                assert(edge && (edge->x>1280*hud.right || edge->y>720*hud.bottom));
            }
        }
    }
    auto z = wild::guideFlight(0, 2, 0, c, 1280, 0, p, 0, 7, false, height);
    assert(std::isfinite(z.x) && std::isfinite(z.y) && std::isfinite(z.z));
}
