#include "guide-flight.h"
#include "world-camera.h"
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
    auto z = wild::guideFlight(0, 2, 0, c, 1280, 0, p, 0, 7, false, height);
    assert(std::isfinite(z.x) && std::isfinite(z.y) && std::isfinite(z.z));
}
