#include "roll-orientation.h"
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::physics;
    using namespace wild::physics::impact_rotation_detail;
    int failures = 0;
    auto check = [&](bool ok, const char *label) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", label);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-10; };
    const double pi = std::acos(-1.0);
    const auto fallen = axis(2, -pi / 4), preview = axis(0, pi / 4);
    RollOrientation value{};
    check(rollOrientation(fallen, preview, value), "opposite directions accepted");
    check(near(value.yaw, pi / 2), "positive yaw sign");
    const auto expected = product(axis(1, pi / 4), preview);
    for (int i = 0; i < 4; ++i)
        check(near(value.target[i], expected[i]), "premultiply target");
    check(rollOrientation(preview, fallen, value) && near(value.yaw, -pi / 2), "negative yaw sign");
    auto neg = fallen;
    for (auto &x : neg)
        x = -x;
    RollOrientation equivalent{};
    check(rollOrientation(neg, preview, equivalent) && near(equivalent.yaw, pi / 2), "quaternion sign");
    const Quaternion identity{0, 0, 0, 1};
    check(rollOrientation(identity, preview, value) && value.yaw == 0, "vertical fallen unchanged");
    for (int i = 0; i < 4; ++i)
        check(near(value.target[i], preview[i]), "vertical target unchanged");
    check(rollOrientation(fallen, identity, value) && value.yaw == 0, "vertical preview unchanged");
    const auto shallow = axis(2, -std::asin(.24) / 2);
    check(rollOrientation(shallow, preview, value) && value.yaw == 0, "threshold below");
    const auto tilted = axis(2, -std::asin(.26) / 2);
    check(rollOrientation(tilted, preview, value) && near(value.yaw, pi / 2), "threshold above");
    const RollOrientation sentinel{{1, 2, 3, 4}, 7};
    value = sentinel;
    check(!rollOrientation({0, 0, 0, 0}, preview, value) && value.target == sentinel.target &&
              value.yaw == sentinel.yaw,
          "zero rejected without output mutation");
    auto invalid = preview;
    invalid[1] = std::numeric_limits<double>::quiet_NaN();
    check(!rollOrientation(fallen, invalid, value) && value.target == sentinel.target &&
              value.yaw == sentinel.yaw,
          "nan rejected without output mutation");
    invalid = preview;
    invalid[0] = std::numeric_limits<double>::infinity();
    check(!rollOrientation(invalid, preview, value) && value.target == sentinel.target &&
              value.yaw == sentinel.yaw,
          "infinity rejected without output mutation");
    if (!failures)
        std::puts("PASS roll orientation");
    return failures ? 1 : 0;
}
