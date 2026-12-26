#include "guide-flight.h"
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
    Camera c{0, 0, 0, 10, 0, 0};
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
    auto z = wild::guideFlight(0, 2, 0, c, 1280, 0, p, 0, 7, false, height);
    assert(std::isfinite(z.x) && std::isfinite(z.y) && std::isfinite(z.z));
}
