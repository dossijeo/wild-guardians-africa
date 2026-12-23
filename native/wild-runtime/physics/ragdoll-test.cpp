#include "ragdoll.h"
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::physics;
    using wild::motion::Matrix;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-8; };
    Matrix world[2];
    world[1].v[13] = -1;
    Links links{};
    for (auto &link : links) {
        link.bone = 0;
        link.tip = 1;
        link.parent = -1;
        link.virtualTip = false;
        link.localTip = {0, 0, 0};
    }
    // A virtual toe lives on the foot node. Its local position follows the foot scale.
    links[13].tip = 0;
    links[13].virtualTip = true;
    links[13].localTip = {0, 1, 0};
    world[0].v[0] = 2;
    world[0].v[5] = 2;
    world[0].v[10] = 2;
    Point origin{3, 4, -5};
    BodyFrame result{};
    check(captureFrame(links, world, 2, origin, result), "capture 14 links");
    check(near(result[0].start[0], 3) && near(result[0].start[1], 4) && near(result[0].start[2], -5),
          "origin added once");
    check(near(result[0].end[1], 3) && near(result[0].length, 1), "negative Y segment");
    check(near(result[0].offset[0], 0) && near(result[0].offset[1], 0) &&
              near(std::abs(result[0].offset[2]), 1) && near(result[0].offset[3], 0),
          "opposite Y orientation");
    check(near(result[13].end[1], 6) && near(result[13].length, 2), "virtual endpoint uses scale");
    auto unchanged = [&](const BodyFrame &a, const BodyFrame &b) {
        for (std::size_t i = 0; i < a.size(); i++)
            if (a[i].start != b[i].start || a[i].end != b[i].end || a[i].length != b[i].length ||
                a[i].offset != b[i].offset)
                return false;
        return true;
    };
    const BodyFrame before = result;
    Links bad = links;
    bad[12].bone = 3;
    check(!captureFrame(bad, world, 2, origin, result) && unchanged(result, before),
          "out of range is transactional");
    bad = links;
    bad[12].tip = 4;
    check(!captureFrame(bad, world, 2, origin, result) && unchanged(result, before),
          "tip out of range is transactional");
    bad = links;
    bad[12].tip = 0;
    check(!captureFrame(bad, world, 2, origin, result) && unchanged(result, before),
          "degenerate segment is transactional");
    Point invalid = origin;
    invalid[1] = std::numeric_limits<double>::quiet_NaN();
    check(!captureFrame(links, world, 2, invalid, result) && unchanged(result, before),
          "nonfinite origin is transactional");
    world[1].v[12] = std::numeric_limits<double>::quiet_NaN();
    check(!captureFrame(links, world, 2, origin, result) && unchanged(result, before),
          "nonfinite matrix is transactional");
    check(!captureFrame(links, nullptr, 2, origin, result) && unchanged(result, before),
          "null world rejected");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
