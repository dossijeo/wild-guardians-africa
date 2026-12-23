#include "fitted-launch.h"
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::physics;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    BodyFrame frame{};
    Links links{};
    LinkSpecs specs{};
    for (int i = 0; i < 14; i++) {
        frame[i].start = {double(i), 0, 0};
        frame[i].end = {double(i), 2, 0};
        frame[i].length = 2;
        frame[i].offset = {0, 0, 0, 1};
        links[i].parent = i ? i - 1 : -1;
        links[i].bone = i;
        links[i].tip = i + 1;
        specs[i] = {"bone", "tip", i ? i - 1 : -1, .2, 'x', -.4, .4};
    }
    CollisionVolumes volumes{};
    volumes[0].samples = 8;
    volumes[0].radius = .4;
    volumes[0].halfHeight = .7;
    volumes[0].offset = {10, 0, 0};
    for (auto &p : volumes[0].hull)
        p = {1, 0, 0};
    LaunchInput input;
    input.scale = 2;
    FittedLaunch result{};
    check(prepareFittedLaunch(frame, links, specs, input, volumes, result), "mixed fitted launch");
    check(near(result.launch.parts[0].radius, .4) && near(result.launch.parts[0].halfHeight, .7),
          "fitted dimensions not scaled twice");
    check(near(result.launch.parts[1].radius, .4), "default capsule uses scale");
    Point out{99, 99, 99};
    check(supportPoint(result.launch.parts[0], result.volumes[0], Point{1, 0, 0}, out), "hull support");
    check(near(out[0], result.launch.parts[0].body.center[0] + 1), "hull does not add offset or scale");
    PartSetup part = result.launch.parts[1];
    part.body.center = {3, 4, 5};
    const double h = std::sqrt(.5);
    part.body.orientation = {0, 0, h, h};
    CollisionVolume capsule{};
    check(supportPoint(part, capsule, Point{1, 0, 0}, out), "rotated capsule support");
    check(near(out[0], 4) && near(out[1], 4) && near(out[2], 5), "rotated capsule extends along X");
    auto hull = result.volumes[0];
    for (auto &p : hull.hull)
        p = {1, 0, 0};
    check(supportPoint(part, hull, Point{0, 1, 0}, out), "rotated repeated hull");
    check(near(out[0], 3) && near(out[1], 5), "rotated hull and tie");
    hull.hull[0] = {1, 1, 7};
    hull.hull[1] = {1, 1, -7};
    check(supportPoint(result.launch.parts[0], hull, Point{0, 2, 0}, out) && out == Point{1, 2, 7},
          "equal scores keep first vertex");
    check(!supportPoint(part, hull, Point{}, out) && out == Point{1, 2, 7}, "zero direction rejected");
    const auto saved = result;
    auto bad = volumes;
    bad[2].samples = 7;
    check(!prepareFittedLaunch(frame, links, specs, input, bad, result), "invalid sample count");
    check(result.launch.parts[0].radius == saved.launch.parts[0].radius &&
              result.volumes[0].hull == saved.volumes[0].hull,
          "failure leaves output");
    bad = volumes;
    bad[0].hull[0][0] = std::numeric_limits<double>::quiet_NaN();
    check(!prepareFittedLaunch(frame, links, specs, input, bad, result), "nonfinite hull rejected");
    check(result.launch.parts[0].radius == saved.launch.parts[0].radius &&
              result.volumes[0].hull == saved.volumes[0].hull,
          "nonfinite failure leaves output");
    Point previous = out;
    Point invalid{std::numeric_limits<double>::quiet_NaN(), 0, 0};
    check(!supportPoint(part, hull, invalid, out) && out == previous, "invalid direction preserves output");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
