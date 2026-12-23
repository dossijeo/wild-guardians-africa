#include "rise-ground.h"
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>

int main() {
    using namespace wild::motion;
    using namespace wild::animation;
    int failures = 0;
    auto check = [&](bool ok, const char *s) {
        if (!ok) {
            std::fprintf(stderr, "FAIL %s\n", s);
            ++failures;
        }
    };
    auto near = [](double a, double b) { return std::abs(a - b) < 1e-6; };
    SupportPoint point{{0, 0, 0}, {0, 0, 0, 0}, {1, 0, 0, 0}};
    SupportAsset asset{"test", 1, {point}, {}};
    JointMatrix palette{};
    for (int i = 0; i < 4; i++)
        palette.v[i * 5] = 1;
    palette.v[12] = 2;
    palette.v[13] = 3;
    const std::array<double, 3> origin{10, 1, -2};
    auto flat = [](void *, double, double) -> double { return 2; };
    auto slope = [](void *, double x, double z) -> double { return .1 * x - .05 * z; };
    auto invalid = [](void *, double, double) -> double { return std::numeric_limits<double>::quiet_NaN(); };
    double clearance = 77;
    check(riseClearance(asset, &palette, 1, origin, flat, nullptr, clearance), "flat clearance");
    check(near(clearance, 2), "deformed sample plus origin");
    check(riseClearance(asset, &palette, 1, origin, slope, nullptr, clearance), "slope clearance");
    check(near(clearance, 2.7), "slope queried at transformed XZ");
    const double saved = clearance;
    check(!riseClearance(asset, &palette, 0, origin, flat, nullptr, clearance) && clearance == saved,
          "short palette unchanged");
    check(!riseClearance(asset, &palette, 1, origin, invalid, nullptr, clearance) && clearance == saved,
          "invalid surface unchanged");
    Matrix parent;
    const double a = .7, c = std::cos(a), s = std::sin(a);
    parent.v = {2 * c, 0, -2 * s, 0, 0, 2, 0, 0, 2 * s, 0, 2 * c, 0, 0, 0, 0, 1};
    Transform hip;
    check(liftRise(hip, parent, 2) && near(hip.v[1], 1), "world lift under parent scale");
    check(shiftRise(hip, parent, {4, 2, -6}) && near(hip.v[0], 2 * c + 3 * s) && near(hip.v[1], 2) &&
              near(hip.v[2], 2 * s - 3 * c),
          "world shift under rotated scaled parent");
    const auto oldHip = hip.v;
    Matrix broken = parent;
    broken.v[5] = 0;
    check(!liftRise(hip, broken, 1) && hip.v == oldHip, "singular parent rejected without mutation");
    Matrix worldHip = parent;
    check(orientRise(hip, parent, worldHip, origin, 1, 6, slope, nullptr), "orient on slope");
    check(std::abs(hip.v[3]) + std::abs(hip.v[4]) + std::abs(hip.v[5]) > 1e-7, "slope changes hip rotation");
    const auto rotated = hip.v;
    check(!orientRise(hip, parent, worldHip, origin, 1, 6, invalid, nullptr) && hip.v == rotated,
          "invalid slope leaves pose");
    check(near(riseTarget(.4, 0), .4) && near(riseTarget(.4, .65), .01), "positive clearance target");
    check(near(riseTarget(-.2, 0), -.2) && near(riseTarget(-.2, .15), .01),
          "penetration target advances in 150ms");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
