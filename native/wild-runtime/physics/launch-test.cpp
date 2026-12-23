#include "body-launch.h"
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
        frame[i].end = {double(i), 1, 0};
        frame[i].length = 1;
        frame[i].offset = {0, 0, 0, 1};
        links[i].parent = i ? i - 1 : -1;
        links[i].bone = i;
        links[i].tip = i + 1;
        specs[i] = {"bone", "tip", i ? i - 1 : -1, .2, 'x', -.4, .4};
    }
    LaunchInput input;
    Launch result{};
    check(prepareLaunch(frame, links, specs, input, result), "valid launch");
    check(near(result.parts[0].body.center[0], 0) && near(result.parts[0].body.center[1], .5),
          "segment center");
    check(near(result.parts[0].mass, 8) && near(result.parts[2].mass, 2), "body masses");
    check(near(result.parts[0].radius, .2) && near(result.parts[0].halfHeight, .3), "capsule dimensions");
    check(near(result.velocity[0], 2.25) && near(result.velocity[1], 1.65), "launch velocity");
    check(result.hinges[0].parent == 0 && near(result.hinges[0].low, -.4) && near(result.hinges[0].high, .4),
          "hinge parent and limits");
    check(result.hinges[0].a1 == Point{1, -.5, 0} && result.hinges[0].a2 == Point{0, -.5, 0},
          "local anchors");
    input.intensity = 99;
    input.direction = {0, -1, 0};
    check(prepareLaunch(frame, links, specs, input, result), "vertical and clamped launch");
    check(near(result.velocity[0], 0) && near(result.velocity[2], 0) &&
              near(result.velocity[1], 1.65 * 1.8 - .8),
          "vertical bounded velocity");
    frame[0].end = {0, -1, 0};
    input.heading = .73;
    specs[1].axis = 'z';
    check(prepareLaunch(frame, links, specs, input, result), "negative Y and rotated hinge");
    check(near(std::abs(result.parts[0].body.orientation[0]), 1), "negative Y orientation");
    check(near(result.hinges[0].f1[0], -std::cos(.365 - std::atan(1.0))) &&
              near(result.hinges[0].f2[1], std::sin(.365 - std::atan(1.0))),
          "rotated hinge frames");
    const auto saved = result;
    Links bad = links;
    bad[4].parent = 14;
    check(!prepareLaunch(frame, bad, specs, input, result), "invalid parent rejected");
    check(result.velocity == saved.velocity && result.parts[0].body.center == saved.parts[0].body.center,
          "invalid parent preserves output");
    LaunchInput invalid = input;
    invalid.mass = 0;
    check(!prepareLaunch(frame, links, specs, invalid, result), "zero mass rejected");
    check(result.velocity == saved.velocity, "bad mass preserves output");
    invalid = input;
    invalid.heading = std::numeric_limits<double>::quiet_NaN();
    check(!prepareLaunch(frame, links, specs, invalid, result), "nonfinite input rejected");
    check(result.velocity == saved.velocity, "nonfinite preserves output");
    auto broken = frame;
    broken[12].length = 0;
    check(!prepareLaunch(broken, links, specs, input, result), "degenerate link rejected");
    check(result.velocity == saved.velocity, "degenerate preserves output");
    broken[12].length = 1;
    broken[12].end = broken[12].start;
    check(!prepareLaunch(broken, links, specs, input, result), "coincident endpoints rejected");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
