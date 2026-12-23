#include "rise-cloth.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>
#include <vector>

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
    SupportPoint a{{1, -1, 0}, {0, 0, 0, 0}, {1, 0, 0, 0}};
    SupportPoint b{{2, 2, 0}, {0, 0, 0, 0}, {1, 0, 0, 0}};
    SupportAsset asset{"test", 1, {a, b}, {}};
    JointMatrix palette{};
    for (int i = 0; i < 4; i++)
        palette.v[i * 5] = 1;
    const ClothPoint origin{10, 1, -2};
    auto flat = [](void *, double, double) -> double { return 0; };
    auto invalid = [](void *, double, double) -> double { return std::numeric_limits<double>::quiet_NaN(); };
    ClothPoint lowest{9, 9, 9};
    double clearance = 77;
    check(lowestCloth(asset, {0, 1}, &palette, 1, origin, flat, nullptr, lowest, clearance), "select lowest");
    check(near(lowest[0], 11) && near(lowest[1], 0) && near(lowest[2], -2) && near(clearance, 0),
          "world position and clearance");
    check(lowestCloth(asset, {1}, &palette, 1, origin, flat, nullptr, lowest, clearance) &&
              near(clearance, 3),
          "subset selection");
    const auto saved = lowest;
    const auto previous = clearance;
    check(!lowestCloth(asset, {2}, &palette, 1, origin, flat, nullptr, lowest, clearance) &&
              lowest == saved && clearance == previous,
          "invalid index transactional");
    check(!lowestCloth(asset, {0}, &palette, 1, origin, invalid, nullptr, lowest, clearance) &&
              lowest == saved && clearance == previous,
          "invalid surface transactional");
    Matrix parent;
    const double angle = .7, c = std::cos(angle), s = std::sin(angle);
    parent.v = {c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1};
    Matrix world = parent;
    Transform cloth;
    const auto initial = cloth.v;
    const ClothPoint tip{11, 0, -2};
    check(bendCloth(cloth, parent, world, origin, tip, 1, 0), "zero weight accepted");
    check(cloth.v == initial, "zero weight unchanged");
    check(bendCloth(cloth, parent, world, origin, tip, 1, 1), "bend under rotated parent");
    const double q = std::min(1.0, std::abs(cloth.v[6]));
    check(2 * std::acos(q) <= .600001, "bend angle limited");
    check(cloth.v != initial, "positive penetration bends");
    const auto bent = cloth.v;
    check(!bendCloth(cloth, parent, world, origin, tip, std::numeric_limits<double>::quiet_NaN(), 1) &&
              cloth.v == bent,
          "invalid penetration transactional");
    check(!bendCloth(cloth, parent, world, origin, tip, 1, std::numeric_limits<double>::quiet_NaN()) &&
              cloth.v == bent,
          "invalid weight transactional");
    if (failures)
        std::fprintf(stderr, "%d failure(s)\n", failures);
    return failures ? 1 : 0;
}
